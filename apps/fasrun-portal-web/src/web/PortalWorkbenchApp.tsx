import { currentUserName } from './member-display.js';
import { useAdminRuntime } from './api/use-admin-runtime.js';
import { AssistantBridge, AgentEntry, AgentPage, type AgentState } from './shell/AgentPage.js';
import { createPortal } from 'react-dom';
import { PageToolbar, useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
import { WorkbenchBanner } from './shell/WorkbenchBanner.js';
import { preferenceKey, readTheme, storePreference } from './shell/language.js';
import { PortalLanguage } from './shell/PortalLanguage.js';
// B1 Portal Application Chrome assembling all 9 built-in frontend plugins (entry, identity, orchestration, insight, environment, spec, knowledge, governance, connect) (SF-8 T011, D-9, TC-UI-006).
import type { PortalAuthSession } from '../auth.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './shell/shell.css';
import { dismissSessionWarning, sessionWarning, LoginRedirect, redirectToLogin } from './api/login.js';
import { PageSkeleton } from './shell/PageSkeleton.js';
import { QuickComposer, quickKey, WizardLeaveDialog, type Draft, readWizard, persistWizard } from './WorkComposer.js';
import { TenantPage, useTenantNotifications, useAdminBindings, isWorkPage } from './TenantPage.js';
import { GettingStarted, GuideBar, UsageGuide, useGettingStarted, useGuideFacts } from './shell/GettingStarted.js';
import {
  platformApi,
  memberApi,
  organizationApi,
  portalApi,
  scopeChangedMessage,
  scopedStreamUrl,
  createAssistantClient,
  livePaths,
  type WorkbenchSummary,
} from './api/portal-api.js';
import { useShell } from './shell/use-shell.js';
import { ProfileCenter } from './shell/ProfileCenter.js';
import { NotificationDrawer, QuotaDrawer, StatusBar } from './shell/details.js';
import { createFrontendAppRegistry, groupShellNav } from '@fasrun/frontend-app';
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
  SearchResultsPage,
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
  type WorkbenchHomePageProps,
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
import {
  createGovernanceWebPlugin,
  XINGHE_BUDGET_POLICIES,
  XINGHE_PLUGIN_REVIEW_REQUESTS,
} from '@fasrun/plugin-governance-web';
import type { PlatformBackupHealthReport } from '@fasrun/plugin-identity-common';
import {
  AboutFasrunPage,
  createIdentityWebPlugin,
  MemberToolbar,
  formatRoleListZh,
  ROLE_LABELS_ZH,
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
  KnowledgeSection,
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
  FASRUN_EDITION,
  FasrunBrandMark,
  TopProgressBar,
  ToastStack,
  SystemBanner,
  Button,
  Clock,
  X,
  ConfirmDialog,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Plus,
  ArrowLeft,
  PanelLeft,
  Bell,
  FasrunThemeProvider,
  formatCostDisplay,
  Menu,
  Search,
  ShellIcon,
  UiSpecimenPage,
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
    roleSummary: [ROLE_LABELS_ZH.team_lead, ROLE_LABELS_ZH.design_reviewer].join(' / '),
    permissions: new Set([
      'work.view',
      'work.create',
      'work.intervene',
      'knowledge.edit',
      'repo.settings',
      'observe.view',
      'node.view',
      'dispatch.view',
      'cost.view',
      'budget.release',
      'insight.usage_view',
      'plugin.view',
      'automation.manage',
      'merge.auto_rule',
    ]),
    hasTeamRole: true,
  },
  org_admin: {
    memberId: 'mem_01J0XINGHE0000000000000001',
    displayName: '陈明远',
    email: 'chen.mingyuan@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.org_admin,
    permissions: new Set([
      'work.view',
      'work.create',
      'work.intervene',
      'knowledge.edit',
      'observe.view',
      'node.view',
      'dispatch.view',
      'member.manage',
      'service_account.manage',
      'cost.view',
      'audit.view',
      'policy.propose',
      'repo.settings',
      'integration.manage',
      'env_template.manage',
      'insight.usage_view',
      'plugin.view',
      'plugin.approve',
      'automation.manage',
      'merge.auto_rule',
    ]),
    hasTeamRole: true,
  },
  operator: {
    memberId: 'mem_01J0XINGHE0000000000000005',
    displayName: '沈清河',
    email: 'shen.qinghe@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.operator,
    permissions: new Set(['work.view', 'observe.view', 'node.view', 'dispatch.view', 'platform.backup_view']),
    hasTeamRole: true,
  },
  security_admin: {
    memberId: 'mem_01J0XINGHE0000000000000006',
    displayName: '许知微',
    email: 'xu.zhiwei@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.security_admin,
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
    roleSummary: ROLE_LABELS_ZH.budget_admin,
    permissions: new Set(['work.view', 'cost.view', 'budget.manage', 'budget.release']),
    hasTeamRole: true,
  },
  platform_auditor: {
    memberId: 'mem_01J0XINGHE0000000000000010',
    displayName: '赵明轩',
    email: 'zhao.mingxuan@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.platform_auditor,
    permissions: new Set(['work.view', 'observe.view', 'audit.view']),
    hasTeamRole: true,
  },
  env_template_admin: {
    memberId: 'mem_01J0XINGHE0000000000000011',
    displayName: '吴思远',
    email: 'wu.siyuan@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.env_template_admin,
    permissions: new Set(['work.view', 'env_template.manage']),
    hasTeamRole: true,
  },
  platform_admin: {
    memberId: 'mem_01J0PLATFORM00000000000001',
    displayName: '陆沉舟',
    email: 'lu.chenzhou@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.platform_admin,
    // Strictly isolated: NO work.view, NO work.create, NO insight.usage_view!
    permissions: new Set([
      'org.provision',
      'telemetry.manage',
      'platform.upgrade',
      'platform.backup_view',
      'platform.manage',
    ]),
    hasTeamRole: false,
  },
  member: {
    memberId: 'mem_01J0XINGHE0000000000000008',
    displayName: '顾星辰',
    email: 'gu.xingchen@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.member,
    permissions: new Set(['work.view', 'work.create']),
    hasTeamRole: false,
  },
  viewer: {
    memberId: 'mem_01J0XINGHE0000000000000009',
    displayName: '韩雨桐',
    email: 'han.yutong@xinghe.tech',
    roleSummary: ROLE_LABELS_ZH.viewer,
    permissions: new Set(['work.view']),
    hasTeamRole: false,
  },
};

export interface PortalWorkbenchAppProps {
  readonly initialDirty?: boolean;
  readonly healthStatus?: 'healthy' | 'degraded' | 'offline';
  readonly initialPath?: string;
  readonly initialTheme?: ResolvedTheme;
  readonly initialOrgId?: string;
  readonly initialTeamId?: string | null;
  readonly authSession?: PortalAuthSession;
  readonly onLogoutConfirmed?: () => void | Promise<void>;
  readonly rolePreset?: PortalRolePreset;
  readonly mobileViewport?: boolean;
  readonly previewSlot?: boolean;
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

export function PortalWorkbenchApp(props: PortalWorkbenchAppProps) {
  return (
    <PortalLanguage key={preferenceKey(props.authSession)} account={preferenceKey(props.authSession)}>
      <Workspace {...props} />
    </PortalLanguage>
  );
}
// Translate effective API capabilities into navigation keys only. Writes still require the original grants.
function navigationPermissions(grants: Iterable<string>) {
  const keys = new Set(grants);
  if (keys.has('schedule.dispatch') && keys.has('observe.view')) {
    keys.add('dispatch.view');
    keys.add('node.view');
  }
  if (keys.has('plugin.approve') || keys.has('plugin.security_review')) keys.add('plugin.view');
  if (keys.has('env_template.manage') || keys.has('member.manage')) keys.add('env_template.view');
  return keys;
}
// Reuse the registered adapter page and its permission checks for inbox links.
const toolbarGroups = { members: '组织', works: '工作', library: '库', insights: '洞察' } as const;

function toolbarFor(path: string) {
  if (['/', '/todos', '/agent', '/search'].includes(path)) return 'none';
  if (path === '/admin/members') return 'members';
  if (path === '/works') return 'works';
  if (['/specs', '/knowledge', '/repos', '/machines'].includes(path)) return 'library';
  if (['/insights/analytics', '/insights/costs', '/insights/activity'].includes(path)) return 'insights';
  return 'standard';
}

function workspaceRoute(path: string) {
  return path === '/admin/adapters' ? '/admin/plugins' : path;
}
function LiveAbout({ home }: { home: () => void }) {
  const [about, setAbout] = useState<Awaited<ReturnType<typeof portalApi.about>>>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void portalApi.about(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setAbout(data);
      },
      () => {
        if (!controller.signal.aborted) fail(true);
      },
    );
    return () => controller.abort();
  }, []);
  if (failed)
    return (
      <section role="alert">
        无法读取版本与许可信息。
        <button type="button" onClick={home}>
          返回首页
        </button>
      </section>
    );
  return about ? <AboutFasrunPage about={about} /> : <PageSkeleton path="/about" />;
}

function SidebarBadge({ count, testId, alert = false }: { count: number; testId: string; alert?: boolean }) {
  const overflow = count > 99;
  return (
    <span
      className={alert ? 'nav-badge fr-alert-count' : 'nav-badge'}
      data-testid={testId}
      data-empty={count === 0}
      title={overflow ? String(count) : undefined}
    >
      {overflow ? '99+' : count}
    </span>
  );
}

function Workspace({
  initialPath = '/',
  initialDirty = false,
  healthStatus,
  initialTheme = 'light',
  initialOrgId = XINGHE_ORG_MAIN_ID,
  initialTeamId = null,
  rolePreset: demoRole = 'team_lead',
  authSession,
  onLogoutConfirmed,
  mobileViewport,
  previewSlot = false,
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
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const rolePreset = authSession
    ? (authSession.roles.find((r): r is PortalRolePreset => Object.hasOwn(ROLE_PERSONAS, r)) ?? 'viewer')
    : demoRole;
  const live = authSession?.apiBacked === true;

  const [summary, setSummary] = useState<WorkbenchSummary>();
  const guideEnabled =
    live && (authSession.permissions.includes('work.view') || authSession.roles.includes('platform_admin'));
  const guideScope = guideEnabled
    ? JSON.stringify([authSession.orgId, authSession.teamId, authSession.user.memberId])
    : '';
  const { facts, onHomeReady } = useGuideFacts(guideScope);
  const [helpOpen, showUsage] = useState(false);
  const guide = useGettingStarted(
    guideScope,
    authSession?.roles ?? [],
    !!authSession?.permissions.includes('work.create'),
    facts,
    !!authSession?.permissions.includes('budget.manage'),
  );
  const { mode: intro, setMode: setIntro } = guide;
  const helpButton = useRef<HTMLButtonElement>(null);
  const closeGuide = () => {
    guide.dismiss();
    helpButton.current?.focus({ preventScroll: true });
  };
  const [updatedScopes, setUpdatedScopes] = useState<{
    session: PortalAuthSession;
    scopes: PortalAuthSession['scopes'];
  }>();
  const portalScopes =
    (updatedScopes && updatedScopes.session === authSession ? updatedScopes.scopes : undefined) ??
    authSession?.scopes ??
    XINGHE_PORTAL_SCOPES;
  const persona = authSession
    ? {
        memberId: authSession.user.memberId,
        displayName: currentUserName(authSession.user),
        email: authSession.user.email,
        roleSummary: formatRoleListZh(authSession.roles),
        permissions: new Set(authSession.permissions),
        hasTeamRole: !!authSession.teamId,
      }
    : ROLE_PERSONAS[rolePreset];

  const [pure, setPure] = useState(previewSlot);
  const landingPath =
    authSession && rolePreset === 'platform_admin' && initialPath === '/' ? '/admin/platform/orgs' : initialPath;
  const [destinationQuery, setDestinationQuery] = useState('');
  const [currentPath, setCurrentPath] = useState(workspaceRoute(landingPath || '/'));
  const [activeSurface, setActiveSurface] = useState<FrontendSurface>(
    landingPath.startsWith('/admin') ? 'admin' : 'workbench',
  );
  const platformOnly = rolePreset === 'platform_admin';
  const admin = activeSurface === 'admin';

  const tenantAdmin = live && admin && !platformOnly && !currentPath.startsWith('/admin/platform/');
  const runtimeSource = useAdminRuntime(tenantAdmin ? authSession : undefined);
  const runtime = runtimeSource.snapshot?.runtime;
  const lists = runtimeSource.snapshot?.lists;
  const [theme, setTheme] = useState<ResolvedTheme>(() => readTheme(preferenceKey(authSession), initialTheme));
  const [orgId, setOrgId] = useState(authSession?.orgId ?? initialOrgId);
  const [teamId, setTeamId] = useState<string | null>(authSession ? authSession.teamId : initialTeamId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(initialCommandPaletteOpen);
  const shell = useShell(initialAssistantOpen, initialDirty);
  const {
    panel,
    setPanel,
    popup,
    setPopup,
    dialog,
    setDialog,
    shortcuts,
    setShortcuts,
    guard,
    markDirty,
    dismiss,
    progress,
    toast,
    notify,
    logout,
    setCollapsed,
  } = shell;
  const inbox = useTenantNotifications(authSession, currentPath, panel === 'notifications', notify, toast);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const clear = () => setTip(null);
    window.addEventListener('resize', clear);
    return () => window.removeEventListener('resize', clear);
  }, []);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [settingsTab, setSettingsTab] = useState('');
  const settingsRoot = useRef<HTMLDivElement>(null);
  const signOut = useCallback(() => {
    persistWizard('');
    if (onLogoutConfirmed) {
      void Promise.resolve(onLogoutConfirmed()).catch(() => notify(msg('退出失败，请重试。'), 'error'));
      return;
    }
    notify(msg('已触发退出登录流程（仅撤销当前 OIDC 浏览器会话，不影响已签发 PAT 与客户端）。'));
  }, [onLogoutConfirmed, notify, msg]);
  const exit = useCallback(() => logout(signOut), [logout, signOut]);
  const searchReturn = useRef('/');
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(initialWorkId);
  const [selectedWorkTab, setSelectedWorkTab] = useState<WorkDetailTabKey>(initialWorkTab);
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(initialExecutionId);
  const [traceWorkFilter, setTraceWorkFilter] = useState(initialTraceFilter);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(initialTraceId);
  const [windowMobile, setWindowMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  // Live stateful Xinghe Tech dataset across all 7 plugins
  const [allPortalWorks, setAllPortalWorks] = useState<readonly WorkbenchWorkSummary[]>(() =>
    authSession ? [] : [...XINGHE_PORTAL_WORKS],
  );
  const [allDetailedWorks, setAllDetailedWorks] = useState<readonly DetailedWorkModel[]>(() =>
    authSession ? [] : [...XINGHE_DETAILED_WORKS],
  );
  const [allTodos, setAllTodos] = useState<readonly TodoItem[]>(() => (authSession ? [] : [...XINGHE_INITIAL_TODOS]));
  const [allNotifications, setAllNotifications] = useState<readonly NotificationItem[]>(() =>
    authSession ? [] : [...XINGHE_INITIAL_NOTIFICATIONS],
  );
  const [allExecutions, setAllExecutions] = useState<readonly ExecutionDetailModel[]>(() =>
    authSession ? [] : [...XINGHE_EXECUTIONS],
  );
  const [allDispatchQueue, setAllDispatchQueue] = useState<readonly DispatchQueueItem[]>(() =>
    authSession ? [] : [...XINGHE_DISPATCH_QUEUE],
  );
  const [allBudgetReleases, setAllBudgetReleases] = useState<readonly BudgetReleaseRequestItem[]>(() =>
    authSession ? [] : [...XINGHE_BUDGET_RELEASES],
  );
  const [allDrifts, setAllDrifts] = useState<readonly SpecDriftFindingView[]>(() =>
    authSession ? [] : [...XINGHE_SPEC_DRIFT_FINDINGS],
  );
  const [allGuidelines, setAllGuidelines] = useState<readonly OrgGuidelineView[]>(() =>
    authSession ? [] : [...XINGHE_ORG_GUIDELINES],
  );
  const [allRepoSettings, setAllRepoSettings] = useState<readonly RepoSettingView[]>(() =>
    authSession ? [] : [...XINGHE_REPO_SETTINGS],
  );
  const [allMemberMachines, setAllMemberMachines] = useState<readonly MemberMachineItem[]>(() =>
    authSession ? [] : [...XINGHE_MEMBER_OWNED_MACHINES],
  );
  const [allEnvTemplates, setAllEnvTemplates] = useState<readonly EnvTemplateAdminItem[]>(() =>
    authSession ? [] : [...XINGHE_ENV_TEMPLATES],
  );
  const [allWorkFeedbacks, setAllWorkFeedbacks] = useState<readonly WorkFeedbackRecord[]>(() =>
    authSession ? [] : [...XINGHE_INITIAL_WORK_FEEDBACKS],
  );
  const [backupReport, setBackupReport] = useState<PlatformBackupHealthReport>(() => XINGHE_PLATFORM_BACKUP_REPORT);
  const [recentSearch, setRecentSearch] = useState<RecentSearchSummary>(() => ({
    recentQueries: authSession ? [] : [...XINGHE_INITIAL_RECENT_SEARCH.recentQueries],
    recentVisits: authSession ? [] : [...XINGHE_INITIAL_RECENT_SEARCH.recentVisits],
  }));

  const isMobile = mobileViewport ?? windowMobile;
  const toolbar = toolbarFor(currentPath);
  const section =
    currentPath === '/knowledge'
      ? new URLSearchParams(
          syncBrowserUrl && typeof window !== 'undefined' ? window.location.search : destinationQuery,
        ).get('tab') === 'library'
        ? 'library'
        : 'workflow'
      : undefined;
  const [toolbarTarget, setToolbarTarget] = useState<HTMLDivElement | null>(null);
  const topbarActions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const actions = topbarActions.current;
    if (!actions || typeof ResizeObserver === 'undefined') return;
    // Role, scope and health changes can resize the controls without resizing the window.
    const observer = new ResizeObserver(([entry]) => {
      if (entry) actions.parentElement?.style.setProperty('--actions-width', entry.contentRect.width + 'px');
    });
    observer.observe(actions);
    return () => observer.disconnect();
  }, [toolbar]);

  useEffect(() => {
    if (mobileViewport !== undefined || typeof window === 'undefined') return;
    const onResize = () => setWindowMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileViewport]);

  // B19 owns its tab state. Select the requested section only after navigation succeeds.
  useEffect(() => {
    if (!live && currentPath === '/settings' && settingsTab) {
      settingsRoot.current?.querySelector<HTMLButtonElement>('#tab-' + settingsTab)?.click();
      setSettingsTab('');
    }
  }, [currentPath, settingsTab, live]);
  useEffect(() => {
    const online = () => setOffline(false),
      lost = () => setOffline(true);
    window.addEventListener('offline', lost);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('offline', lost);
      window.removeEventListener('online', online);
    };
  }, []);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || document.querySelector('.wc-dialog')) return;
      if (event.key === 'Escape' || event.metaKey || event.ctrlKey || event.key === '?') setTip(null);
      const cmd = event.metaKey || event.ctrlKey;
      if (event.key === 'Escape') {
        if (dialog) setDialog(null);
        else if (shortcuts) setShortcuts(false);
        else if (commandPaletteOpen) setCommandPaletteOpen(false);
        else if (panel) setPanel(null);
        else if (popup) setPopup(popup === 'workspace' ? 'user' : '');
        else if (drawerOpen) setDrawerOpen(false);
        else if (helpOpen) showUsage(false);
        else if (intro === 'guide') closeGuide();
        return;
      }
      if (dialog || shortcuts) return;
      if (cmd && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((v) => !v);
        setPopup('');
      } else if (cmd && event.key === '\\') {
        event.preventDefault();
        if (isMobile) setDrawerOpen((v) => !v);
        else setCollapsed((v) => !v);
        setTip(null);
      } else if (cmd && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        setCommandPaletteOpen(false);
        setPopup('');
        setPanel((v) => (v === 'assistant' ? null : 'assistant'));
      } else if (
        event.key === '?' &&
        !cmd &&
        !(
          event.target instanceof Element &&
          event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')
        )
      ) {
        event.preventDefault();
        setShortcuts(true);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [
    intro,
    helpOpen,
    closeGuide,
    drawerOpen,
    dialog,
    shortcuts,
    commandPaletteOpen,
    panel,
    popup,
    isMobile,
    setPanel,
    setPopup,
    setShortcuts,
    setDialog,
    setCollapsed,
  ]);

  const activeOrgScope = useMemo(
    () => portalScopes.workbenchScopes.find((o) => o.orgId === orgId) ?? portalScopes.workbenchScopes[0],
    [orgId, portalScopes],
  );
  const activeTeamScope = useMemo(
    () => activeOrgScope?.teams.find((t) => t.teamId === teamId) ?? null,
    [activeOrgScope, teamId],
  );

  const roleSummary = useMemo(() => {
    if (rolePreset !== 'team_lead') return persona.roleSummary;
    if (activeTeamScope) return formatRoleListZh(activeTeamScope.roles);
    if (activeOrgScope && activeOrgScope.orgRoles.length > 0) return formatRoleListZh(activeOrgScope.orgRoles);
    return persona.roleSummary;
  }, [rolePreset, persona.roleSummary, activeOrgScope, activeTeamScope]);

  const activeScopeRoleSummary = roleSummary
    .split(' · ')
    .map((part) => part.split(' / ').map(msg).join(' / '))
    .join(' · ');
  const orgName = activeOrgScope?.name ?? authSession?.orgName ?? '星河科技';
  const teamName = activeTeamScope?.name ?? msg('全部团队');

  // Scoped Entry Workbench snapshot
  const scopedState = useMemo<WorkbenchStateSnapshot>(() => {
    const works = allPortalWorks.filter((w) => w.orgId === orgId && (teamId === null || w.teamId === teamId));
    const scopedWorkIds = new Set(works.map((w) => w.id));
    const allWorkIdsByOrg = new Set(allPortalWorks.filter((w) => w.orgId === orgId).map((w) => w.id));

    const todos = allTodos.filter((t) => t.orgId === orgId && (teamId === null || t.teamId === teamId));
    const notifications = allNotifications.filter((n) => {
      if (n.orgId !== orgId) return false;
      if (teamId && n.teamId) return teamId === n.teamId;
      if (teamId === null) return true;
      if (!n.workId || !allWorkIdsByOrg.has(n.workId)) return true;
      return scopedWorkIds.has(n.workId);
    });
    const nodes = authSession
      ? []
      : XINGHE_PORTAL_NODES.filter(
          (node) => node.orgId === orgId && (teamId === null || node.teamIds.includes(teamId)),
        );
    const repos = authSession ? [] : XINGHE_PORTAL_REPOS.filter((repo) => repo.orgId === orgId);
    const searchCorpus = authSession
      ? []
      : XINGHE_SEARCH_CORPUS.filter(
          (item) =>
            item.orgId === orgId &&
            (!teamId || !allWorkIdsByOrg.has(item.entityId) || scopedWorkIds.has(item.entityId)),
        );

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
      ...(authSession && !platformOnly
        ? {
            searchRemote: (q: string, signal: AbortSignal) => portalApi.search(orgId, teamId, q, signal),
            loadRecent: (signal: AbortSignal) => portalApi.recent(signal),
          }
        : {}),
      searchCorpus,
      recentSearch,
    };
  }, [
    orgId,
    teamId,
    orgName,
    teamName,
    allPortalWorks,
    allTodos,
    allNotifications,
    recentSearch,
    authSession,
    platformOnly,
  ]);

  // Scoped Orchestration snapshot (B3/B4/B5/B6/C1)
  const scopedOrchestration = useMemo<OrchestrationStateSnapshot>(
    () => ({
      orgId,
      orgName,
      teamId,
      teamName,
      works: allDetailedWorks.filter((w) => w.orgId === orgId && (teamId === null || w.teamId === teamId)),
      executions: allExecutions.filter((e) => e.orgId === orgId && (teamId === null || e.teamId === teamId)),
      dispatchQueue: authSession
        ? (runtime?.dispatchQueue ?? [])
        : allDispatchQueue.filter((q) => q.orgId === orgId && (teamId === null || q.teamId === teamId)),
      budgetReleases: allBudgetReleases.filter((b) => b.orgId === orgId && (teamId === null || b.teamId === teamId)),
      escalations: authSession
        ? (runtime?.escalations ?? [])
        : XINGHE_ESCALATIONS.filter((e) => e.orgId === orgId && (teamId === null || e.teamId === teamId)),
      teamBacklogs: authSession
        ? (runtime?.teamBacklogs ?? [])
        : XINGHE_TEAM_BACKLOGS.filter((b) => b.orgId === orgId && (teamId === null || b.teamId === teamId)),
    }),
    [
      orgId,
      orgName,
      teamId,
      teamName,
      allDetailedWorks,
      allExecutions,
      allDispatchQueue,
      allBudgetReleases,
      runtime,
      authSession,
    ],
  );

  // The local workbench uses the same team boundary as the live session.
  const visibleRepoSettings = useMemo(
    () =>
      orgId === XINGHE_ORG_MAIN_ID
        ? allRepoSettings.filter((r) => !teamId || (r.teamId ? r.teamId === teamId : r.teamName === teamName))
        : [],
    [allRepoSettings, orgId, teamId, teamName],
  );
  const visibleRepoNames = useMemo(() => new Set(visibleRepoSettings.map((r) => r.repo)), [visibleRepoSettings]);

  // Scoped Spec snapshot (B8)
  const scopedSpec = useMemo<SpecWebStateSnapshot>(
    () => ({
      orgId,
      orgName,
      requirements: XINGHE_CURRENT_REQUIREMENTS.filter((r) => visibleRepoNames.has(r.repo)),
      drifts: allDrifts.filter((d) => visibleRepoNames.has(d.repo)),
    }),
    [orgId, orgName, allDrifts, visibleRepoNames],
  );

  // Scoped Knowledge snapshot (B9/B10)
  const scopedKnowledge = useMemo<KnowledgeWebStateSnapshot>(
    () => ({
      orgId,
      orgName,
      orgMaxAutonomyLevel: 'L2',
      guidelines: allGuidelines.filter((g) => !teamId || !g.teamId || g.teamId === teamId),
      processTemplates: XINGHE_PROCESS_TEMPLATES,
      specTemplates: XINGHE_SPEC_TEMPLATES,
      fasfiles: XINGHE_FASFILE_CACHES.filter((f) => visibleRepoNames.has(f.repo)),
      repoSettings: visibleRepoSettings,
    }),
    [orgId, orgName, teamId, allGuidelines, visibleRepoSettings, visibleRepoNames],
  );

  // Scoped Insight Traces snapshot (C2)
  const scopedInsight = useMemo<InsightTracesStateSnapshot>(
    () => ({
      orgId,
      orgName,
      teamId,
      teamName,
      traces: authSession
        ? []
        : XINGHE_OBSERVABLE_TRACES.filter((t) => t.orgId === orgId && (teamId === null || t.teamId === teamId)),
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
      ...(authSession?.controlPlane ? { controlPlane: authSession.controlPlane } : {}),
      versionPolicy: authSession
        ? (runtime?.versionPolicy ?? { minSupportedVersion: '—', maxSupportedVersion: '—' })
        : XINGHE_NODE_VERSION_POLICY,
      nodes: authSession
        ? (runtime?.nodes ?? [])
        : XINGHE_MANAGED_NODES.filter((n) => n.orgId === orgId && (teamId === null || n.teamIds.includes(teamId))),
    }),
    [orgId, orgName, teamId, teamName, authSession, runtime],
  );

  const navigate = useCallback(
    (nextPath: string, afterNavigation?: () => void) => {
      const [route = '', query] = (nextPath.startsWith('/') ? nextPath : `/${nextPath}`).split('?');
      const normalized = workspaceRoute(route);
      const incoming = new URLSearchParams(query);
      guard(() => {
        setPure(false);
        if (normalized === '/search' && currentPath !== '/search') {
          searchReturn.current = syncBrowserUrl ? window.location.pathname + window.location.search : currentPath;
        }
        setDestinationQuery(query ?? '');
        setCurrentPath(normalized);
        if (incoming.has('work')) {
          setSelectedWorkId(incoming.get('work'));
          const tab = incoming.get('tab');
          setSelectedWorkTab(
            incoming.has('run')
              ? 'executions'
              : tab === 'executions' || tab === 'plan' || tab === 'review' || tab === 'activity'
                ? tab
                : 'spec',
          );
        }
        if (!isWorkPage(currentPath) || !isWorkPage(normalized)) progress('route', 320);
        dismiss();
        setTip(null);
        setCommandPaletteOpen(false);
        setActiveSurface(normalized.startsWith('/admin') ? 'admin' : 'workbench');
        setDrawerOpen(false);
        if (syncBrowserUrl && typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          for (const key of [
            'run',
            'node',
            'action',
            'profile',
            'welcome',
            'drift',
            'connector',
            'todo',
            'template',
            'capability',
            'repo',
            'q',
            'tab',
            'status',
            'filter',
          ])
            params.delete(key);
          if (normalized === '/works' || normalized === '/works/new') params.delete('work');
          if (isWorkPage(currentPath) && !isWorkPage(normalized)) {
            for (const name of [
              'scope',
              'source',
              'level',
              'mode',
              'sort',
              'view',
              'initiator',
              'failed',
              'hideEnded',
              'listTab',
            ])
              params.delete(name);
          }
          if (normalized === '/works' && isWorkPage(currentPath)) {
            const previous = new URLSearchParams(window.location.search);
            for (const name of ['repo', 'q']) if (previous.has(name)) params.set(name, previous.get(name)!);
            const status = previous.get('listTab') ?? (currentPath === '/works' ? previous.get('tab') : null);
            if (status) params.set('tab', status);
            params.delete('listTab');
          }
          incoming.forEach((value, key) => params.set(key, value));
          const querySuffix = params.toString() ? `?${params.toString()}` : '';
          window.history.replaceState(null, '', `${route}${querySuffix}`);
        }
        if (normalized === '/admin/members' && incoming.get('action') === 'create')
          window.dispatchEvent(new Event('fasrun:create-team'));
        const profile = incoming.get('profile');
        if (profile === 'pat' || profile === 'notifications') {
          setSettingsTab(profile);
          shell.open('profile');
        }
        afterNavigation?.();
      });
    },
    [syncBrowserUrl, guard, progress, dismiss, currentPath],
  );

  const settingsReturn = useRef('/');
  const openSettings = (tab: string) => {
    if (currentPath !== '/settings') settingsReturn.current = currentPath;
    setSettingsTab(tab);
    navigate('/settings');
  };
  useEffect(() => {
    function changed() {
      notify(scopeChangedMessage, 'error');
    }
    window.addEventListener('fasrun:scope-changed', changed);
    return () => window.removeEventListener('fasrun:scope-changed', changed);
  }, [notify]);
  useEffect(() => {
    if (!live) return;
    const tab = new URLSearchParams(window.location.search).get('profile');
    if (tab === 'notifications' || tab === 'pat') {
      setSettingsTab(tab);
      shell.open('profile');
    }
  }, [live]);
  const profileWasOpen = useRef(false);
  useEffect(() => {
    if (profileWasOpen.current && panel !== 'profile' && syncBrowserUrl) {
      const url = new URL(window.location.href);
      url.searchParams.delete('profile');
      window.history.replaceState(null, '', url);
    }
    profileWasOpen.current = panel === 'profile';
  }, [panel, syncBrowserUrl]);
  const assistantDirty = useRef(false);
  const onAssistantDirty = useCallback((value: boolean) => {
    assistantDirty.current = value;
  }, []);
  const canStayInAdmin = useRef<(path: string, permissions: string[]) => boolean>(() => false);
  useEffect(() => {
    if (!authSession) return;
    try {
      const key = 'fasrun.switchedScope';
      const raw = sessionStorage.getItem(key);
      if (!raw) return;
      sessionStorage.removeItem(key);
      const saved = JSON.parse(raw) as {
        orgId: string;
        teamId: string | null;
        sub: string;
        fallback: boolean;
        until: number;
      };
      if (
        saved.until > Date.now() &&
        saved.sub === authSession.user.sub &&
        saved.orgId === authSession.orgId &&
        saved.teamId === authSession.teamId
      ) {
        const name = authSession.teamName ?? authSession.orgName + ' · 全部团队';
        notify('已切换至「' + name + '」' + (saved.fallback ? '，已返回工作台概览' : ''), 'success');
      }
    } catch {
      /* Storage may be disabled. */
    }
  }, [authSession, notify]);
  const switching = useRef(false);
  const [scopePending, setScopePending] = useState(false);
  const switchSession = useCallback(
    async (orgId: string, teamId: string | null, retry = false) => {
      if (!authSession || switching.current) return;
      switching.current = true;
      setScopePending(true);
      const target = { orgId, teamId };
      const fromAdmin = currentPath.startsWith('/admin/');
      const destination = currentPath === '/works/detail' ? '/works' : currentPath;
      try {
        const response = await fetch('/auth/scope', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(fromAdmin ? { ...target, surface: 'admin' } : target),
        });
        const body = await response.text();
        if (response.ok) {
          let fallback = fromAdmin;
          if (fromAdmin && body) {
            const next = JSON.parse(body) as { permissions: string[]; hasAdminAccess: boolean };
            fallback = !next.hasAdminAccess || !canStayInAdmin.current(workspaceRoute(destination), next.permissions);
          }
          try {
            sessionStorage.setItem(
              'fasrun.switchedScope',
              JSON.stringify({ ...target, fallback, sub: authSession.user.sub, until: Date.now() + 60000 }),
            );
          } catch {
            /* Continue switching without a toast. */
          }
          window.location.replace(fallback ? '/' : destination);
          return;
        }
        if (response.status === 401) {
          // Resume once, only for the same identity. Core rechecks the requested scope.
          if (!retry)
            try {
              sessionStorage.setItem(
                'fasrun.pendingScope',
                JSON.stringify({
                  ...target,
                  sub: authSession.user.sub,
                  until: Date.now() + 300000,
                }),
              );
            } catch {
              /* Storage may be disabled. Login still restores the default scope. */
            }
          redirectToLogin(destination);
          return;
        }
        notify(
          response.status === 403
            ? msg('当前账号无权访问该范围。')
            : response.status === 409
              ? msg('团队范围已变更，请刷新页面。')
              : msg('暂时无法加载目标范围，请稍后重试。'),
          'error',
        );
      } catch {
        notify(msg('连接失败，请检查网络后重试。'), 'error');
      }
      switching.current = false;
      setScopePending(false);
    },
    [authSession, notify, msg, currentPath],
  );
  useEffect(() => {
    if (!authSession) return;
    try {
      const raw = sessionStorage.getItem('fasrun.pendingScope');
      if (!raw) return;
      sessionStorage.removeItem('fasrun.pendingScope');
      const target = JSON.parse(raw) as { sub: string; until: number; orgId: string; teamId: string | null };
      if (
        target.sub === authSession.user.sub &&
        target.until > Date.now() &&
        typeof target.orgId === 'string' &&
        (target.teamId === null || typeof target.teamId === 'string') &&
        (target.orgId !== authSession.orgId || target.teamId !== authSession.teamId)
      ) {
        void switchSession(target.orgId, target.teamId, true);
      }
    } catch {
      /* No resumable switch. */
    }
  }, [authSession, switchSession]);

  const handleSelectScope = useCallback(
    (nextOrgId: string, nextTeamId: string | null) => {
      guard(() => {
        dismiss();
        setDrawerOpen(false);
        if (authSession) {
          void switchSession(nextOrgId, nextTeamId);
          return;
        }
        setSelectedWorkId(null);
        setSelectedExecutionId(null);
        setSelectedTraceId(null);
        setTraceWorkFilter('');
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
      }, assistantDirty.current);
    },
    [syncBrowserUrl, guard, dismiss, authSession, switchSession],
  );

  const changePreviewNotification = useCallback((id: string, action: 'unread' | 'archive' | 'restore') => {
    setAllNotifications((items) =>
      items.map((n) =>
        n.id !== id
          ? n
          : action === 'unread'
            ? { ...n, readAt: null }
            : { ...n, archivedAt: action === 'restore' ? null : new Date().toISOString() },
      ),
    );
  }, []);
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
        notify(
          adoptedRecommendation
            ? `已采纳推荐项（处理人：${persona.displayName}）`
            : `已提交待办决策（处理人：${persona.displayName}）`,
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
        const ids = new Set(scopedState.notifications.filter((n) => !n.archivedAt).map((n) => n.id));
        setAllNotifications((prev) =>
          prev.map((n) => (ids.has(n.id) && n.readAt === null ? { ...n, readAt: now } : n)),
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
        if (authSession) void portalApi.visit(entityType, entityId, title).catch(() => undefined);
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
    [orgId, persona.displayName, persona.memberId, scopedState.notifications],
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
        notify(`已提交澄清回答并恢复执行，结论同步回写飞书卡片与工单。`);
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
        notify(`${labels[action]}（操作人：${persona.displayName}，已写入审计）`);
      },
      onReleaseQueueItem: (queueItemId) => {
        setAllDispatchQueue((prev) =>
          prev.map((item) => (item.id === queueItemId ? { ...item, released: true } : item)),
        );
        notify(`已由 ${persona.displayName} 放行优先调度（已写入治理审计）。`);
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
        notify(`已调整待调度队列顺序（操作人：${persona.displayName}，已写入治理审计）。`);
      },
      onDecideBudgetRelease: (releaseId, decision) => {
        setAllBudgetReleases((prev) =>
          prev.map((item) => (item.id === releaseId ? { ...item, status: decision } : item)),
        );
        notify(
          decision === 'approved'
            ? `已由 ${persona.displayName} 批准超预算强制上限放行（已写入治理审计）。`
            : `已由 ${persona.displayName} 拒绝超预算放行，任务将自动降级或保持挂起。`,
        );
      },
      onAuditDataRefRead: (workId, refId) => {
        notify(`已记录数据引用 ${refId}（工作 ${workId}）的访问审计。`, 'info');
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
        notify(
          `已提交工作反馈（${rating === 'satisfied' ? '满意' : '不满意'}）：仅枚举评分已写入 product_event，备注仅用于洞察汇总与复盘。`,
        );
      },
    }),
    [allDetailedWorks, navigate, orgId, persona.displayName, persona.memberId],
  );

  const handleCreateWorkSubmit = useCallback(
    (values: CreateWorkFormValues) => {
      markDirty(false);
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
      notify(`已发起工作 ${key}「${values.title}」（触发人：${persona.displayName}，已签发不可变授权记录）。`);
    },
    [allDetailedWorks.length, orgId, persona.displayName, markDirty],
  );

  const handleCreateDriftFixWork = useCallback(
    (drift: SpecDriftFindingView) => {
      const fixKey = drift.fixWorkKey ?? '';
      setAllDrifts((prev) => prev.map((d) => (d.id === drift.id ? { ...d, status: 'work_created' } : d)));
      notify(`已确认发起漂移修正工作 ${fixKey}（仓库：${drift.repo}，操作人：${persona.displayName}）。`);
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
  memberMachinesRef.current =
    orgId === XINGHE_ORG_MAIN_ID
      ? allMemberMachines.filter(
          (n) => !teamId || n.orgShared || (n.teamIds ? n.teamIds.includes(teamId) : n.servedTeams.includes(teamName)),
        )
      : [];
  const envTemplatesRef = useRef(allEnvTemplates);
  envTemplatesRef.current = allEnvTemplates;
  const backupReportRef = useRef(backupReport);
  backupReportRef.current = backupReport;
  const settingsMetaRef = useRef({
    orgName,
    memberEmail: persona.email,
    roleSummary: activeScopeRoleSummary,
    ...(authSession ? { provider: authSession.provider } : {}),
  });
  settingsMetaRef.current = {
    orgName,
    memberEmail: persona.email,
    roleSummary: activeScopeRoleSummary,
    ...(authSession ? { provider: authSession.provider } : {}),
  };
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
    if (authSession) return { scopeMode: 'member', allowedTeamIds: teamId ? [teamId] : [], scopeLabel: teamName };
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
  }, [rolePreset, teamId, teamName, authSession]);

  // Workbench cards share the scope of the work list, node inventory and personal insights.
  const day = new Date();
  const today = day.toLocaleDateString('sv-SE');
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  const monday = day.toLocaleDateString('sv-SE');
  const homeCards = useMemo<WorkbenchHomePageProps['cards']>(() => {
    const machines = new Map(
      scopedState.nodes.map((node) => {
        const teams =
          activeOrgScope?.teams
            .filter((team) => node.teamIds.includes(team.teamId) && (!teamId || team.teamId === teamId))
            .map((team) => team.name)
            .join('、') ?? '';
        const running = scopedOrchestration.executions.filter(
          (run) => run.nodeHostname === node.hostname && run.status === 'running',
        ).length;
        const expires = persona.permissions.has('node.view')
          ? scopedEnvironment.nodes.find((n) => n.nodeId === node.id)?.mtlsCertExpiresAt
          : undefined;
        const left = expires ? Date.parse(expires) - Date.parse(today) : NaN;
        return [node.id, { teams, running, expiry: left >= 0 && left <= 30 * 86400000 ? expires : undefined }] as const;
      }),
    );
    const { allowedTeamIds, scopeMode } = personalInsightScope;
    const rows = XINGHE_M5_ATTRIBUTION_DAILY_RECORDS.filter(
      (row) =>
        row.orgId === orgId &&
        (!teamId || row.teamId === teamId) &&
        (!allowedTeamIds || allowedTeamIds.includes(row.teamId)) &&
        (scopeMode !== 'member' || row.triggerMemberId === persona.memberId),
    );
    const spend = new Map<string, number>();
    const showCost = persona.permissions.has('cost.view') && persona.permissions.has('insight.usage_view');
    if (showCost) {
      for (const row of rows) {
        if (row.metricDate < monday || row.metricDate > today) continue;
        spend.set(row.repo, (spend.get(row.repo) ?? 0) + row.teamApiCostUsd);
      }
    }
    const costs = showCost ? Array.from(spend, ([repo, usd]) => ({ repo, usd })).sort((a, b) => b.usd - a.usd) : null;
    const merges = rows.flatMap((row) => row.activityEntries).filter((event) => event.kind === 'pr_merged');
    const completed = scopedState.works
      .filter((work) => work.status === 'completed')
      .map(({ id, key, title }) => {
        const pr = scopedOrchestration.works
          .find((work) => work.id === id)
          ?.reviewPrs.find((item) => item.status === 'merged')?.prNumber;
        const mergedAt = merges.find((event) => event.workId === id)?.occurredAt;
        return { id, key, title, pr, mergedAt };
      })
      .sort((a, b) => (b.mergedAt ?? '').localeCompare(a.mergedAt ?? ''));
    return { machines, completed, costs };
  }, [
    activeOrgScope,
    orgId,
    teamId,
    persona,
    personalInsightScope,
    scopedState,
    scopedEnvironment,
    scopedOrchestration,
    monday,
    today,
  ]);
  const cardsRef = useRef(homeCards);
  cardsRef.current = homeCards;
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
  const getHomeRun = useCallback((workId: string, canViewCost: boolean) => {
    const { works, executions } = orchStateRef.current;
    const latest = works.find((work) => work.id === workId)?.latestExecutionId;
    const run = executions.find((item) => item.workId === workId && item.id === latest && item.status === 'running');
    if (!run) return undefined;
    const step = run.steps.findIndex((item) => item.status === 'running');
    return {
      id: run.id,
      durationMs: run.durationMs,
      progress: step < 0 ? '执行中' : `执行 · ${step + 1}/${run.steps.length}`,
      usage:
        run.callMode === 'personal_subscription'
          ? '个人订阅'
          : canViewCost && run.costCents !== undefined
            ? formatCostDisplay({ callMode: run.callMode, costCents: run.costCents }).displayText
            : '',
      open: () => orchActionsRef.current.onOpenExecutionDetail(run.id),
    };
  }, []);

  const bindings = useAdminBindings({
    session: tenantAdmin ? authSession : undefined,
    onHomeReady,
    path: currentPath,
    inbox,
    notify,
    navigate,
    onSummary: setSummary,
  });
  const navPermissions = navigationPermissions(bindings.data?.permissions ?? persona.permissions);
  const adminRef = useRef(bindings);
  adminRef.current = bindings;
  const operationalRef = useRef(runtimeSource);
  operationalRef.current = runtimeSource;
  const registry = useMemo(() => {
    const stableActions: WorkbenchActions = {
      resolveTodo: (input) => actionsRef.current.resolveTodo(input),
      markNotificationRead: (id) => actionsRef.current.markNotificationRead(id),
      markAllNotificationsRead: () => actionsRef.current.markAllNotificationsRead(),
      toggleNotificationSaved: (id) => actionsRef.current.toggleNotificationSaved(id),
      recordSearchQuery: (q) => actionsRef.current.recordSearchQuery(q),
      recordEntityVisit: (t, id, title) => actionsRef.current.recordEntityVisit(t, id, title),
    };

    const reorder = (id: string, direction: 'up' | 'down' | 'first') => {
      const rows = orchStateRef.current.dispatchQueue;
      const index = rows.findIndex((r) => r.id === id);
      const dest = direction === 'first' ? 0 : index + (direction === 'up' ? -1 : 1);
      if (index < 0 || dest < 0 || dest >= rows.length) return;
      const ids = rows.map((r) => r.workId);
      ids.splice(dest, 0, ...ids.splice(index, 1));
      void portalApi
        .reorder([...new Set(ids)])
        .then(() => operationalRef.current.refresh())
        .catch((err: Error) => notify(err.message, 'error'));
    };
    const stableOrchActions: OrchestrationActions = {
      onOpenWorkDetail: (id, tab) => orchActionsRef.current.onOpenWorkDetail(id, tab),
      onOpenExecutionDetail: (id) => orchActionsRef.current.onOpenExecutionDetail(id),
      onOpenTraceForWork: (workKey, traceId) => orchActionsRef.current.onOpenTraceForWork(workKey, traceId),
      onAnswerWaitingInput: (id, ans) => orchActionsRef.current.onAnswerWaitingInput(id, ans),
      onInterveneExecution: (id, act, note) => orchActionsRef.current.onInterveneExecution(id, act, note),
      onReleaseQueueItem: (id) => (live ? reorder(id, 'first') : orchActionsRef.current.onReleaseQueueItem(id)),
      onReorderQueueItem: (id, dir) => (live ? reorder(id, dir) : orchActionsRef.current.onReorderQueueItem?.(id, dir)),
      onDecideBudgetRelease: (id, dec) => orchActionsRef.current.onDecideBudgetRelease?.(id, dec),
      onAuditDataRefRead: (wId, rId) => orchActionsRef.current.onAuditDataRefRead(wId, rId),
      onSubmitWorkFeedback: (wId, rating, comment) =>
        orchActionsRef.current.onSubmitWorkFeedback?.(wId, rating, comment),
    };

    const entryPlugin = createEntryWebPlugin({
      onOpenTodoWork: (id) => stableOrchActions.onOpenWorkDetail(id, 'spec'),
      getTodoExecution: (id) => {
        const { works, executions } = orchStateRef.current;
        const latest = works.find((w) => w.id === id)?.latestExecutionId;
        return executions.find((e) => e.workId === id && e.id === latest)?.code;
      },
      onHomeDirtyChange: markDirty,
      getHomeRun,
      getHomeCards: () => cardsRef.current,
      getState: () => stateRef.current,
      getNotificationProps: () => ({ admin: rolePreset === 'org_admin', onChange: changePreviewNotification }),
      actions: stableActions,
      getInitialSearchQuery: () => searchQueryRef.current,
      getSearchReturn: () => searchReturn.current,
    });

    const identityPlugin = createIdentityWebPlugin({
      getAboutData: () => XINGHE_ABOUT_DATA,
      getSettingsMeta: () => settingsMetaRef.current,
      ...(authSession
        ? {
            ...(live ? { getPlatformSettingsProps: () => ({ api: platformApi }) } : {}),
            teamLead: authSession.roles.includes('team_lead') && !authSession.roles.includes('org_admin'),
            getPlatformOrgsProps: () => ({
              organizations: authSession.organizations ?? [],
              ...(live ? organizationApi : {}),
            }),
            ...(live
              ? {
                  getAdminMembersProps: () => {
                    const data = adminRef.current.data?.admin.directory;
                    return {
                      directoryFailed: adminRef.current.loadFailed || (!adminRef.current.loading && !data),
                      retryDirectory: adminRef.current.refresh,
                      orgName: authSession.orgName,
                      liveDirectory: data
                        ? {
                            ...memberApi,
                            selectTeam: (id: string) => handleSelectScope(authSession.orgId, id),
                            actorId: authSession.user.memberId,
                            data,
                            orgId: authSession.orgId,
                            refresh: adminRef.current.refresh,
                            refreshScopes: async () => {
                              const res = await fetch('/auth/scopes/refresh', {
                                method: 'POST',
                                headers: { 'content-type': 'application/json' },
                                body: JSON.stringify({ orgId: authSession.orgId, teamId: authSession.teamId }),
                              });
                              if (!res.ok) throw Error('已保存，团队列表更新失败，请刷新工作台');
                              const result = (await res.json()) as {
                                scopes: PortalAuthSession['scopes'];
                                reload: boolean;
                              };
                              if (result.reload) window.location.reload();
                              else setUpdatedScopes({ session: authSession, scopes: result.scopes });
                            },
                          }
                        : null,
                    };
                  },
                }
              : {
                  getAdminMembersProps: () => ({
                    orgName: authSession.orgName,
                    previewTeamId: authSession.teamId,
                    teamName: authSession.teamName ?? '',
                  }),
                }),
          }
        : {}),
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
      onToggleTheme: toggleTheme,
      onLogout: exit,
    });

    const orchestrationPlugin = createOrchestrationWebPlugin({
      getState: () => orchStateRef.current,
      getWorkDecision: (memberId, workId) => {
        const current = () =>
          stateRef.current.todos.find(
            (t) => t.workId === workId && t.status === 'pending' && t.assigneeMemberIds.includes(memberId),
          );
        const todo = current();
        if (!todo || (todo.kind !== 'waiting_input' && todo.kind !== 'needs_human')) return;
        const card = todo.decisionCard;
        return {
          id: todo.id,
          kind: todo.kind,
          prompt: card.blockingReason,
          options: card.options,
          recommended: card.recommendedOptionId ?? card.options.find((opt) => opt.recommended)?.id,
          custom: card.allowFreeTextAnswer === true,
          submit(answer) {
            const latest = current();
            if (latest?.id !== todo.id) return;
            if ('selectedOptionId' in answer) {
              const option = latest.decisionCard.options.find((opt) => opt.id === answer.selectedOptionId);
              if (!option) return;
              actionsRef.current.resolveTodo({
                todoId: todo.id,
                selectedOptionId: option.id,
                adoptedRecommendation:
                  option.id ===
                  (latest.decisionCard.recommendedOptionId ??
                    latest.decisionCard.options.find((opt) => opt.recommended)?.id),
              });
            } else if (latest.decisionCard.allowFreeTextAnswer && answer.freeTextAnswer.trim()) {
              actionsRef.current.resolveTodo({
                todoId: todo.id,
                freeTextAnswer: answer.freeTextAnswer.trim(),
                adoptedRecommendation: false,
              });
            }
          },
        };
      },
      getPendingWorkIds: (memberId) =>
        stateRef.current.todos
          .filter((t) => t.status === 'pending' && t.assigneeMemberIds.includes(memberId))
          .map((t) => t.workId),
      actions: stableOrchActions,
      getSelectedWorkId: () => selectedWorkIdRef.current,
      getSelectedWorkTab: () => selectedWorkTabRef.current,
      getSelectedExecutionId: () => selectedExecutionIdRef.current,
      ...(subscribeExecutionEvents ? { subscribeExecutionEvents } : {}),
      ...(sseStreamUrl
        ? { sseStreamUrl: authSession ? scopedStreamUrl(sseStreamUrl, authSession) : sseStreamUrl }
        : {}),
      getCreateWorkRepos: () =>
        knowledgeStateRef.current.repoSettings.map((r) => ({
          repo: r.repo,
          defaultProcessKey: r.defaultProcessTemplateKey,
          defaultAutonomyLevel: r.autonomyLevel,
        })),
      onCreateWorkSubmit: (values) => createWorkSubmitRef.current(values),
      getProactiveProps: () =>
        authSession
          ? {
              readOnly: true,
              teamName: orchStateRef.current.teamName,
              pendingCount: operationalRef.current.snapshot?.runtime?.waiting ?? 0,
              initialRules: [],
              initialObservations: [],
              ...adminRef.current.data?.admin.proactive,
            }
          : {
              onAuditNotice: (msg) => notify(msg),
              onConvertObservationToWork: (obs, createdKey) => {
                const target = activeTeamScope ?? activeOrgScope?.teams[0];
                if (!target) return;
                const workId = `wrk_pro_${Date.now()}`;
                setAllPortalWorks((prev) => [
                  {
                    id: workId,
                    key: createdKey,
                    orgId,
                    teamId: target.teamId,
                    teamName: target.name,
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
            },
      getMergeRulesProps: () =>
        authSession
          ? { readOnly: true, initialRules: [], initialAssessments: [], ...adminRef.current.data?.admin.merge }
          : {
              onAuditNotice: (msg) => notify(msg),
            },
    });

    const insightPlugin = createInsightWebPlugin({
      getState: () => ({
        ...insightStateRef.current,
        ...(authSession ? { traces: operationalRef.current.snapshot?.lists.traces ?? [] } : {}),
      }),
      actions: {
        ...(authSession
          ? {
              loadTrace: portalApi.loadTrace,
              searchTraces: (filter, signal) => portalApi.searchTraces(authSession, filter, signal),
            }
          : {}),
        onOpenWorkDetail: (workId) => orchActionsRef.current.onOpenWorkDetail(workId, 'review'),
        onOpenExecutionDetail: (executionId) => orchActionsRef.current.onOpenExecutionDetail(executionId),
      },
      getInitialWorkFilter: () => traceWorkFilterRef.current,
      getInitialTraceId: () => selectedTraceIdRef.current,
      getUsageInsightsProps: () =>
        authSession
          ? { rollups: [], m5AttributionRows: [], feedbacks: [], report: adminRef.current.data?.admin.report }
          : {
              feedbacks: workFeedbacksRef.current,
            },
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
      getEnvTemplates: () =>
        authSession
          ? (operationalRef.current.snapshot?.lists.templates ?? []).map((t) => ({
              ...t,
              saveModels: async (config: NonNullable<EnvTemplateAdminItem['modelConfig']>) => {
                await portalApi.saveTemplateModels(t.id, t.version, config);
                await operationalRef.current.refresh();
              },
            }))
          : envTemplatesRef.current,
      ...(!authSession
        ? {
            onBumpEnvTemplateVersion: (templateId: string) => {
              setAllEnvTemplates((prev) =>
                prev.map((t) =>
                  t.id === templateId ? { ...t, version: t.version + 1, updatedAt: new Date().toISOString() } : t,
                ),
              );
            },
          }
        : {}),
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
      ...(authSession
        ? {
            getAuditProps: () => ({
              orgId: authSession.orgId,
              events: adminRef.current.data?.admin.events ?? [],
              orgName: authSession.orgName,
              canViewPlatformChain: false,
            }),
            getBudgetsProps: () => ({
              readOnlyReason: '预算保存功能尚未接入，当前仅可查看预算策略与用量。',
              canManageBudgets: false,
              policies: adminRef.current.data?.admin.budgets ?? [],
            }),
            getSecurityPoliciesProps: () => ({
              orgId: authSession.orgId,
              orgName: authSession.orgName,
              policies: adminRef.current.data?.securityPolicies ?? [],
              proposals: adminRef.current.data?.securityProposals ?? [],
              canConfirm: false,
              autonomy: adminRef.current.autonomy,
            }),
          }
        : {}),
      getPluginsProps: () =>
        authSession
          ? {
              readOnly: true,
              initialInstalled: adminRef.current.data?.admin.plugins ?? [],
              initialRequests: operationalRef.current.snapshot?.lists.requests ?? [],
            }
          : {
              initialRequests: envStateRef.current.orgId === XINGHE_ORG_MAIN_ID ? XINGHE_PLUGIN_REVIEW_REQUESTS : [],
              onAuditNotice: (msg) => notify(msg),
            },
    });
    const connectPlugin = createConnectWebPlugin(
      authSession
        ? {
            getIntegrationsProps: () => adminRef.current.integration ?? { integrations: [] },
            getAccessProps: () => adminRef.current.access ?? { mcpClients: [] },
          }
        : {},
    );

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
  }, [
    subscribeExecutionEvents,
    sseStreamUrl,
    exit,
    markDirty,
    getHomeRun,
    authSession,
    rolePreset,
    changePreviewNotification,
  ]);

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

  const assistantClient = useMemo(
    () => (live ? createAssistantClient(authSession, 'workbench', true) : undefined),
    [live, authSession],
  );
  canStayInAdmin.current = (path, permissions) => {
    const grants = navigationPermissions(permissions);
    const nav = path.startsWith('/admin/platform/')
      ? registry.getVisiblePlatformNavItems(grants)
      : registry.getVisibleNavItems('admin', grants);
    return nav.some((i) => i.path === path);
  };
  const adminNavItems = (
    platformOnly
      ? registry.getVisiblePlatformNavItems(navPermissions)
      : registry.getVisibleNavItems('admin', navPermissions)
  ).filter(
    (item) =>
      !authSession ||
      item.group !== 'platform' ||
      (platformOnly && (item.path === '/admin/platform/orgs' || (live && item.path === '/admin/platform/settings'))),
  );
  const visibleNavItems = admin
    ? adminNavItems
    : platformOnly
      ? []
      : registry
          .getVisibleNavItems('workbench', navPermissions)
          .filter((item) => !live || livePaths.includes(item.path));
  const groups = groupShellNav(visibleNavItems).map((section) => ({
    ...section,
    group: msg(section.group),
    links: section.links.map((link) => ({ ...link, label: msg(link.label), sidebarLabel: msg(link.sidebarLabel) })),
  }));
  const showAdminEntry =
    adminNavItems.length > 0 &&
    (!authSession ||
      portalScopes.adminScopes.some((o) => o.orgId === orgId) ||
      adminNavItems.some((item) => item.path !== '/admin/usage-insights'));
  const showBackupAlertStrip =
    !authSession &&
    activeSurface === 'admin' &&
    persona.permissions.has('platform.backup_view') &&
    (backupReport.alertLevel === 'critical' || !backupReport.status.walArchiveHealthy);
  const showCreateWork = registry.canShowCreateWorkAction(persona.permissions);
  const showStatusBar = admin && showAdminEntry && !platformOnly;
  const resolution = registry.resolvePage(currentPath, navPermissions);

  const unreadNotificationCount = live
    ? inbox.unread
    : scopedState.notifications.filter((n) => !n.readAt && !n.archivedAt).length;

  const counts = tenantAdmin
    ? runtimeSource.snapshot?.summary
    : live && summary?.orgId === orgId && summary.memberId === persona.memberId && summary.teamId === teamId
      ? summary
      : undefined;
  const bannerScope = JSON.stringify([orgId, persona.memberId, teamId]);
  const adminDataReady: Partial<Record<string, boolean>> = {
    '/admin/dispatch': !!runtime,
    '/admin/nodes': !!runtime,
    '/admin/traces': !!lists?.traces,
    '/admin/plugins': !!lists?.requests,
    '/admin/env-templates': !!lists?.templates,
  };
  const missingRuntime =
    tenantAdmin &&
    adminDataReady[currentPath] === false &&
    (currentPath !== '/admin/plugins' || persona.permissions.has('plugin.request'));
  const badges: Record<string, number | undefined> = {
    '/works': counts?.activeWorks,
    '/todos': counts?.pendingTodos,
    '/repos': counts?.repositories,
    '/specs': counts?.currentSpecs,
  };
  const onlineNodeCount = live
    ? (counts?.onlineNodes ?? 0)
    : scopedState.nodes.filter((n) => n.status === 'online' || n.status === 'busy').length;

  const [assistantRevision, refreshAssistant] = useState(0);
  const [agentState, reportAgent] = useState<AgentState>();
  const profileProps = {
    memberId: persona.memberId,
    notify,
    name: persona.displayName,
    email: persona.email,
    summary: activeScopeRoleSummary,
    theme,
    toggle: toggleTheme,
    logout: exit,
    initial: settingsTab,
    admin: authSession
      ? authSession.roles.includes('org_admin') || authSession.roles.includes('platform_admin')
      : rolePreset === 'org_admin' || rolePreset === 'platform_admin',
    permissions: persona.permissions,
    provider: authSession?.provider,
    live,
  };
  const showAgent = !admin && !platformOnly;
  const agentActive = showAgent && currentPath === '/agent';
  useEffect(() => {
    if (agentActive && panel === 'assistant') navigate('/', () => setPanel('assistant'));
  }, [agentActive, panel, navigate]);
  const currentGroup = groups.find((group) => group.links.some((link) => link.item.path === currentPath));
  const currentPageTitle = agentActive
    ? 'Fasrun Agent'
    : (currentGroup?.links.find((link) => link.item.path === currentPath)?.label ??
      (resolution.status === 'ok' ? resolution.page.title : msg('个人工作台')));

  const draftScope = JSON.stringify([orgId, teamId, persona.memberId]);
  const quickSnapshot = useRef<Draft | undefined>(undefined);
  const wizardSnapshot = useRef<Draft | undefined>(undefined);
  const [retained, setRetained] = useState(() => readWizard(draftScope));
  function loginWithDraft() {
    if (quickSnapshot.current) persistWizard(draftScope, quickSnapshot.current, quickKey);
    redirectToLogin();
  }
  const [expiring, setExpiring] = useState(sessionWarning);
  useEffect(() => {
    if (!live) return;
    function hold() {
      if (quickSnapshot.current) persistWizard(draftScope, quickSnapshot.current, quickKey);
      setExpiring(true);
    }
    window.addEventListener('fasrun:session-expiring', hold);
    return () => window.removeEventListener('fasrun:session-expiring', hold);
  }, [draftScope, live]);
  const lastDraftScope = useRef(draftScope);
  const rememberWizard = useCallback(
    (value: Draft | undefined, dirty = true) => {
      wizardSnapshot.current = value;
      persistWizard(draftScope, dirty ? value : undefined);
      if (!value) setRetained(undefined);
    },
    [draftScope],
  );
  const retainedDraft = retained?.scope === draftScope ? retained.draft : undefined;
  useEffect(() => {
    if (lastDraftScope.current === draftScope) return;
    lastDraftScope.current = draftScope;
    quickSnapshot.current = undefined;
    setRetained(undefined);
    if (!readWizard(draftScope)) persistWizard(draftScope);
  }, [draftScope]);
  const [composer, setComposer] = useState<{
    scope: string;
    open: boolean;
    draft?: Draft;
    wizard?: Draft;
  }>();
  const local = composer?.scope === draftScope ? composer : undefined;
  useEffect(() => {
    if (!local?.open) quickSnapshot.current = undefined;
  }, [local?.open]);
  const recovered = useRef('');
  useEffect(() => {
    if (!live || !showCreateWork || currentPath !== '/' || recovered.current === draftScope) return;
    const saved = readWizard(draftScope, quickKey);
    if (!saved) return;
    recovered.current = draftScope;
    shell.toast({
      id: 'quick-recovery',
      tone: 'info',
      message: '有未提交的快捷工作草稿',
      action: {
        label: '恢复草稿',
        run: () => setComposer((prev) => (prev?.open ? prev : { scope: draftScope, open: true, draft: saved.draft })),
      },
    });
  }, [live, showCreateWork, currentPath, draftScope, shell]);
  function clearQuick() {
    quickSnapshot.current = undefined;
    persistWizard(draftScope, undefined, quickKey);
  }
  const startWizard = useCallback(
    (title: string, copy?: Draft) => {
      navigate('/works/new', () =>
        setComposer({
          scope: draftScope,
          open: false,
          ...(copy ? { wizard: copy } : title ? { wizard: { title } } : {}),
        }),
      );
    },
    [navigate, draftScope],
  );
  const handleCreateWork = () => {
    if (!live || admin) return navigate('/works/new');
    if (!showCreateWork) return;
    setCommandPaletteOpen(false);
    setPopup('');
    setComposer({ ...local, scope: draftScope, open: true });
  };
  useEffect(() => {
    if (!live || admin || !showCreateWork || local?.open || panel || dialog || popup || commandPaletteOpen || shortcuts)
      return;
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.key.toLowerCase() !== 'c' ||
        document.querySelector('.todo-inbox .opt-card:nth-child(3)') ||
        document.querySelector('[role=dialog],dialog[open],[role=listbox]') ||
        [document.activeElement, e.target].some(
          (el) =>
            el instanceof Element &&
            el.closest('input,textarea,select,[role=textbox],[contenteditable]:not([contenteditable=false])'),
        )
      )
        return;
      e.preventDefault();
      setComposer((prev) => ({ ...(prev?.scope === draftScope ? prev : {}), scope: draftScope, open: true }));
    }
    window.addEventListener('keydown', shortcut, true);
    return () => window.removeEventListener('keydown', shortcut, true);
  }, [live, admin, showCreateWork, local?.open, panel, dialog, popup, commandPaletteOpen, shortcuts, draftScope]);
  useEffect(() => {
    if (
      composer &&
      (composer.scope !== draftScope ||
        (!composer.open && !composer.draft && composer.wizard && currentPath !== '/works/new'))
    )
      setComposer(undefined);
  }, [currentPath, composer, draftScope]);
  const mini = shell.collapsed && !isMobile;
  const visibleNodes = platformOnly ? [] : scopedState.nodes;
  const total = live ? (counts?.totalNodes ?? 0) : visibleNodes.length;
  const machineCount = live && !counts ? '—' : onlineNodeCount + '/' + total;
  const { cluster } = runtimeSource;
  const health = offline
    ? 'offline'
    : tenantAdmin
      ? (cluster?.status ?? 'pending')
      : (healthStatus ??
        (admin ? 'healthy' : !onlineNodeCount ? 'offline' : onlineNodeCount * 2 < total ? 'degraded' : 'healthy'));
  const latencyMs = tenantAdmin ? cluster?.latency : admin ? 24 : 18;
  const latency = health === 'offline' || latencyMs === undefined ? '—' : latencyMs + ' ms';
  const healthText = { healthy: msg('正常'), offline: msg('离线'), degraded: msg('降级'), pending: ' —' };
  const healthLabel = (admin ? msg('集群') : msg('执行节点')) + healthText[health];
  const canSeeBudget =
    !platformOnly && persona.permissions.has('cost.view') && persona.permissions.has('insight.usage_view');
  const [usage, setUsage] = useState<{
    session: PortalAuthSession;
    row: Awaited<ReturnType<typeof portalApi.quota>>;
  }>();
  const accountOpen = popup === 'user' || popup === 'workspace';
  const [productVersion, setProductVersion] = useState<string>();
  useEffect(() => {
    if (!live || !accountOpen || productVersion) return;
    const controller = new AbortController();
    void portalApi
      .about(controller.signal)
      .then((info) => {
        if (!controller.signal.aborted) setProductVersion(info.productVersion);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [live, accountOpen, productVersion]);
  const menuOpen = accountOpen || tenantAdmin;
  useEffect(() => {
    if (!live || !canSeeBudget || !menuOpen) return;
    const controller = new AbortController();
    void portalApi
      .quota(authSession, controller.signal)
      .catch(() => undefined)
      .then((row) => {
        if (!controller.signal.aborted) setUsage({ session: authSession, row });
      });
    return () => controller.abort();
  }, [live, authSession, canSeeBudget, menuOpen]);
  const quotaRow = live && usage?.session === authSession && canSeeBudget ? usage?.row : undefined;
  const budget =
    !authSession && canSeeBudget
      ? XINGHE_BUDGET_POLICIES.find(
          (b) =>
            b.orgId === orgId &&
            (teamId ? b.scopeType === 'team' && b.scopeLabel === teamName : b.scopeType === 'organization'),
        )
      : undefined;
  const menuQuota = quotaRow
    ? {
        percent: Math.round(quotaRow.usagePct),
        organization: quotaRow.policy.scopeType === 'organization',
        example: false,
      }
    : budget && budget.monthlyLimitUsd > 0
      ? {
          percent: Math.round((100 * budget.teamApiSpendUsd) / budget.monthlyLimitUsd),
          organization: budget.scopeType === 'organization',
          example: true,
        }
      : undefined;
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    storePreference(preferenceKey(authSession) + '.theme', next);
  }
  const switchLabel = admin ? msg('返回工作台') : msg('进入管理控制台');
  const switchSurface = () => navigate(admin ? '/' : (adminNavItems[0]?.path ?? '/'));
  const canSwitch = showAdminEntry && !(admin && platformOnly);
  const workspace = {
    teamHint: (id: string | null) => {
      if (live) {
        if (id !== teamId) return '';
        const count = portalScopes.workbenchScopes.find((o) => o.orgId === orgId)?.teams.length ?? 0;
        const summaryText = counts ? '待办 ' + counts.pendingTodos + ' · 节点 ' + machineCount : '';
        return id ? summaryText : '聚合 ' + count + ' 个团队' + (summaryText ? ' · ' + summaryText : '');
      }
      if (!admin)
        return (
          msg('待办 ') +
          allTodos.filter((t) => t.orgId === orgId && (!id || t.teamId === id) && t.status === 'pending').length
        );
      if (!persona.permissions.has('node.view')) return '';
      const nodes = XINGHE_MANAGED_NODES.filter((n) => n.orgId === orgId && (!id || n.teamIds.includes(id)));
      return nodes.filter((n) => ['busy', 'online'].includes(n.status)).length + '/' + nodes.length + msg(' 节点');
    },
    ...(!platformOnly && persona.permissions.has('member.manage')
      ? { onCreateTeam: () => navigate('/admin/members?tab=teams&action=create') }
      : {}),
    scopes: live
      ? {
          ...portalScopes,
          // Selecting a workspace without console access returns to its workbench.
          adminScopes: portalScopes.workbenchScopes,
        }
      : platformOnly
        ? { ...portalScopes, adminScopes: [], workbenchScopes: [] }
        : portalScopes,
    surface: activeSurface,
    currentOrgId: orgId,
    currentTeamId: teamId,
    onSelectScope: handleSelectScope,
  };
  const scopes = admin ? portalScopes.adminScopes : portalScopes.workbenchScopes;
  const canQuickCreate = live && !admin && showCreateWork;
  const commands = [
    ...(canQuickCreate
      ? [
          {
            label: '快捷发起工作',
            hint: 'C',
            testId: 'cmd-create-work',
            section: '工作',
            icon: <Plus size={16} />,
            run: handleCreateWork,
          },
          {
            label: '完整新建工作',
            testId: 'cmd-full-create-work',
            section: '工作',
            icon: <Plus size={16} />,
            run: () => startWizard(''),
          },
        ]
      : []),
    ...groups.flatMap(({ group, links }) =>
      links.map(({ item, Icon, label }) => ({
        label,
        section: admin ? msg('管理台导航') : msg('工作台导航'),
        hint: group,
        icon: <Icon size={16} strokeWidth={1.75} />,
        run: () => navigate(item.path),
      })),
    ),
    ...(!admin && !platformOnly
      ? scopedState.works.slice(0, 5).map((work) => ({
          label: work.key + ' · ' + work.title,
          section: msg('近期工作项'),
          hint: msg('工作'),
          icon: <ShellIcon name="inbox" />,
          run: () => orchestrationActions.onOpenWorkDetail(work.id),
        }))
      : []),
    ...(platformOnly
      ? []
      : scopes.flatMap((org) =>
          org.teams.map((t) => ({
            label: msg('切换团队：') + t.name,
            hint: org.name,
            icon: <ShellIcon name="home" />,
            run: () => handleSelectScope(org.orgId, t.teamId),
          })),
        )),
    ...(canSwitch
      ? [{ label: switchLabel, icon: admin ? <ArrowLeft size={16} /> : <PanelLeft size={16} />, run: switchSurface }]
      : []),
    {
      label: admin ? msg('打开 AI 运维助手') : msg('打开 AI 助手'),
      hint: '⌘J',
      icon: <ShellIcon name="sparkle" />,
      run: () => shell.open('assistant'),
    },
    ...visibleNavItems
      .filter((item) => !groups.some((g) => g.links.some((l) => l.item === item)))
      .map((item) => ({ label: item.label, section: msg('其他页面'), run: () => navigate(item.path) })),
  ];
  const quick = admin
    ? ([
        [msg('发起高优工作'), msg('投递至当前团队执行队列'), '/works/new', <Plus key="plus" size={16} />],
        [msg('下发节点巡检'), msg('查看机器与执行节点'), '/admin/nodes', <ShellIcon key="server" name="server" />],
        [
          msg('新增安全策略提议'),
          msg('查看组织安全策略'),
          '/admin/security-policies',
          <ShellIcon key="shield" name="shieldCheck" />,
        ],
        [msg('登记团队预算放行'), msg('查看团队预算与成本'), '/admin/budgets', <ShellIcon key="coin" name="coin" />],
      ] as const)
    : ([
        [
          live ? '完整新建工作' : msg('新建执行工作'),
          msg('投递至当前团队执行队列'),
          '/works/new',
          <Plus key="plus" size={16} />,
        ],
        [msg('从规格模板创建'), msg('复用团队标准规格与验收清单'), '/specs', <ShellIcon key="spec" name="fileText" />],
        [msg('发起代码评审 (PR)'), msg('触发 AI 预审与端到端验证'), '/repos', <ShellIcon key="pr" name="gitBranch" />],
        [
          msg('接入执行节点'),
          msg('绑定个人开发机或团队 Runner'),
          '/machines',
          <ShellIcon key="runner" name="server" />,
        ],
      ] as const);
  const inspect = () => {
    setPopup('');
    if (tenantAdmin) {
      void runtimeSource.checkCluster().then((status) => {
        if (!status) return;
        toast({
          id: 'check',
          tone: status === 'healthy' ? 'success' : status === 'offline' ? 'error' : 'warning',
          message: msg('自检完成 · ') + 'Fasrun ' + msg('集群') + healthText[status],
        });
      });
      return;
    }
    toast({ id: 'check', tone: 'loading', message: msg('正在自检') + (admin ? msg('集群') : msg('执行节点')) });
    progress('check', 1200, () =>
      toast({
        id: 'check',
        tone: health === 'healthy' ? 'success' : health === 'offline' ? 'error' : 'warning',
        message: msg('自检完成 · ') + healthLabel,
      }),
    );
  };
  const assistantLabel = admin ? msg('AI 运维助手 ⌘J') : msg('AI 助手 ⌘J');
  const helpLabel = admin ? msg('帮助与文档') : msg('帮助中心');
  function showTip(event: React.MouseEvent | React.FocusEvent) {
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest<HTMLElement>('[data-shell-tip]');
    const text = anchor?.dataset.shellTip;
    if (!anchor || !text || anchor.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) return;
    const r = anchor.getBoundingClientRect();
    const side = !!anchor.closest('.sidebar');
    if (side && !mini && anchor.hasAttribute('data-tip-on-overflow')) {
      const label = anchor.querySelector('.nav-item-label, .fr-footer-label');
      if (label && label.scrollWidth <= label.clientWidth) return;
    }
    const x = side ? r.right + 5 : r.left + r.width / 2 - 50;
    const y = side ? r.top + r.height / 2 - 14 : r.bottom + 8;
    setTip({ text, x: Math.max(8, Math.min(innerWidth - 160, x)), y: y + 28 > innerHeight ? r.top - 36 : y });
  }
  function hideTip(event: React.MouseEvent | React.FocusEvent) {
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest('[data-shell-tip]');
    if (anchor && !(event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) setTip(null);
  }
  function closeFooterMenu() {
    setPopup('');
    setDrawerOpen(false);
  }
  function openSearch() {
    setDrawerOpen(false);
    setPopup('');
    setCommandPaletteOpen(true);
  }
  const notificationsActive = currentPath === '/notifications';
  function openNotifications() {
    setDrawerOpen(false);
    if (!notificationsActive) shell.open('notifications');
  }
  const notificationsLabel = msg('通知中心 · ') + unreadNotificationCount + msg(' 条未读');
  const sidebar = (
    <aside className="sidebar" data-testid={isMobile ? 'mobile-nav-drawer' : 'desktop-sidebar'}>
      {!isMobile && (
        <div className="sidebar-edge-wrap">
          <button
            type="button"
            className="sidebar-edge-btn"
            data-testid="sidebar-toggle"
            aria-label={mini ? msg('展开侧栏') : msg('收起侧栏')}
            aria-expanded={!mini}
            onClick={() => {
              setCollapsed(!mini);
              setTip(null);
            }}
          >
            {mini ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
          <span className="edge-tooltip">{mini ? msg('展开侧栏') : msg('收起侧栏')} ⌘\</span>
        </div>
      )}
      <div className="sidebar-shortcuts" data-testid="sidebar-shortcuts">
        <button
          type="button"
          className="nav-item sidebar-search"
          data-testid="sidebar-search-trigger"
          aria-label={msg('搜索')}
          aria-keyshortcuts="Meta+K Control+K"
          data-shell-tip={mini ? msg('全局搜索与命令 ⌘K') : undefined}
          onClick={openSearch}
        >
          <Search size={16} />
          <span className="nav-item-label">{msg('搜索')}</span>
          {!mini && <kbd aria-hidden="true">⌘K</kbd>}
        </button>
        <AgentEntry
          active={agentActive}
          visit={() => {
            if (showAgent) navigate('/agent');
            else {
              setDrawerOpen(false);
              shell.open('assistant');
            }
          }}
          status={agentState ?? (onlineNodeCount ? '在线' : '离线')}
        />
        {!platformOnly && (
          <button
            type="button"
            className={'nav-item sidebar-notifications' + (notificationsActive ? ' active' : '')}
            aria-current={notificationsActive ? 'page' : undefined}
            data-testid="sidebar-notifications-btn"
            aria-label={notificationsLabel}
            aria-expanded={notificationsActive ? undefined : panel === 'notifications'}
            data-shell-tip={mini ? notificationsLabel : undefined}
            onClick={openNotifications}
          >
            <Bell size={16} />
            <span className="nav-item-label">{msg('通知')}</span>
            {unreadNotificationCount > 0 && (
              <SidebarBadge count={unreadNotificationCount} testId="sidebar-unread-badge" />
            )}
          </button>
        )}
      </div>
      {groups.length > 0 && <hr className="sidebar-shortcuts-divider" />}
      <div
        className="sidebar-nav"
        role={admin ? undefined : 'navigation'}
        aria-label={admin ? undefined : msg('个人工作台') + msg('导航')}
        onScroll={() => setTip(null)}
      >
        {groups.map(({ group, testId, links }) => (
          <div
            key={group}
            role={admin ? 'navigation' : undefined}
            aria-label={admin ? group + msg('导航') : undefined}
            data-testid={testId}
            className="nav-group"
          >
            {admin && <div className="nav-group-title">{group}</div>}
            {links
              .slice()
              .sort((a, b) => visibleNavItems.indexOf(a.item) - visibleNavItems.indexOf(b.item))
              .map(({ item, sidebarLabel: label, Icon, order }) => {
                const badge = live && !admin ? badges[item.path] : item.badgeCount?.(ctx);
                const available = !tenantAdmin || adminDataReady[item.path] !== false;
                const showBadge =
                  available && badge !== undefined && (admin || badge > 0 || Object.hasOwn(badges, item.path));
                const navLabel = showBadge ? label + ' (' + badge + ')' : label;
                const active =
                  currentPath === item.path ||
                  (item.path === '/works' &&
                    ['/works/detail', '/executions/detail', '/works/new'].includes(currentPath));
                return (
                  <button
                    type="button"
                    key={item.id}
                    style={{ order }}
                    data-nav-item-id={item.id}
                    data-guide-target={guide.target === item.path || undefined}
                    data-testid={'nav-item-' + item.id}
                    aria-label={mini || (showBadge && badge > 99) ? navLabel : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={'nav-item' + (active ? ' active' : '')}
                    onClick={() => navigate(item.path)}
                    data-shell-tip={navLabel}
                    data-tip-on-overflow=""
                  >
                    <Icon size={16} strokeWidth={1.75} />
                    <span className="nav-item-label">{label}</span>
                    {showBadge && (
                      <SidebarBadge
                        count={badge}
                        alert={item.path === '/admin/plugins' && badge > 0}
                        testId={'nav-badge-' + item.id}
                      />
                    )}
                  </button>
                );
              })}
          </div>
        ))}
      </div>
      <div className="sidebar-footer">
        <div className="fr-anchor" data-popup="help">
          <button
            type="button"
            className="fr-footer-action"
            aria-label={helpLabel}
            data-shell-tip={mini && !popup ? helpLabel : undefined}
            data-testid="help-trigger"
            ref={helpButton}
            aria-expanded={popup === 'help'}
            onClick={() => shell.toggle('help')}
          >
            <span className="fr-footer-icon">
              <CircleHelp size={16} />
            </span>
            <span className="fr-footer-label">{helpLabel}</span>
          </button>
          {popup === 'help' && (
            <div className="shell-pop fr-help">
              {guideEnabled && (
                <>
                  <button
                    type="button"
                    aria-label={msg('新手入门')}
                    onClick={() => {
                      closeFooterMenu();
                      setIntro('guide');
                    }}
                  >
                    {msg('新手入门')}
                    <small>{guide.complete ? msg('已完成') : guide.done.length + ' / ' + guide.steps.length}</small>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeFooterMenu();
                      setIntro('welcome');
                    }}
                  >
                    {msg('查看欢迎引导')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeFooterMenu();
                      guide.reset();
                    }}
                  >
                    {msg('重置新手引导进度')}
                  </button>
                  <hr />
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  closeFooterMenu();
                  if (intro === 'guide') setIntro('mini');
                  showUsage(true);
                }}
              >
                {msg('使用指南')}
              </button>
              <button
                type="button"
                onClick={() => {
                  closeFooterMenu();
                  setShortcuts(true);
                }}
              >
                {msg('快捷键一览')}
                <kbd className="kbd-cap">?</kbd>
              </button>
              <button type="button" data-testid="help-about" onClick={() => navigate('/about')}>
                {msg('版本更新日志')}
                <small>v2.4</small>
              </button>
              <hr />
              <button
                type="button"
                onClick={() => {
                  closeFooterMenu();
                  notify(msg('问题反馈 · 请将页面路径、操作步骤及脱敏截图交给组织管理员。'), 'info');
                }}
              >
                {msg('问题反馈')}
              </button>
            </div>
          )}
        </div>
        <div
          data-popup={popup === 'workspace' ? 'workspace' : 'user'}
          data-tip-on-overflow=""
          data-shell-tip={!popup ? persona.displayName + msg(' · 个人信息中心') : undefined}
        >
          <UserMenu
            placement="sidebar"
            expanded={accountOpen}
            onExpandedChange={(open) => setPopup(open ? 'user' : '')}
            productVersion={live ? productVersion : undefined}
            scopeSwitcher={
              (workspace.surface === 'admin' ? workspace.scopes.adminScopes : workspace.scopes.workbenchScopes).length >
                0 && (
                <ScopeSwitcher
                  {...workspace}
                  variant="account"
                  expanded={popup === 'workspace'}
                  onExpandedChange={(open) => setPopup(open ? 'workspace' : 'user')}
                />
              )
            }
            organization={platformOnly ? '' : orgName}
            memberId={persona.memberId}
            memberDisplayName={persona.displayName}
            memberEmail={persona.email}
            roleSummary={activeScopeRoleSummary}
            theme={theme}
            onToggleTheme={toggleTheme}
            onOpenAbout={() => navigate('/about')}
            onLogout={() => guard(signOut)}
            onOpenSettings={() => {
              closeFooterMenu();
              document
                .querySelector<HTMLButtonElement>(
                  isMobile ? '[data-testid="mobile-menu-toggle"]' : '[data-testid="user-menu-trigger-sidebar"]',
                )
                ?.focus();
              setSettingsTab('profile');
              shell.open('profile');
            }}
            {...(canSwitch ? { surfaceLabel: switchLabel, onSwitchSurface: switchSurface } : {})}
            onShortcuts={() => {
              closeFooterMenu();
              setShortcuts(true);
            }}
            {...(!platformOnly && (!authSession || quotaRow)
              ? {
                  onQuota: () => {
                    closeFooterMenu();
                    shell.open('quota');
                  },
                }
              : {})}
            {...(menuQuota ? { quota: menuQuota } : {})}
          />
        </div>
      </div>
    </aside>
  );
  return (
    <FasrunThemeProvider theme={theme}>
      <AssistantBridge
        preview={live ? undefined : scopedState}
        key={draftScope}
        session={live ? authSession : undefined}
        query={destinationQuery}
        teams={portalScopes.workbenchScopes.find((o) => o.orgId === orgId)?.teams ?? []}
        onSelectTeam={(id) => handleSelectScope(orgId, id)}
        onDraftChange={onAssistantDirty}
        revision={assistantRevision}
        client={assistantClient}
        open={agentActive || panel === 'assistant'}
        pageMode={agentActive}
        orgName={scopedState.orgName}
        teamName={scopedState.teamName}
        surface={activeSurface}
        currentPath={currentPath}
        currentPageTitle={currentPageTitle}
        workId={currentPath === '/works/detail' ? (selectedWorkId ?? undefined) : undefined}
        memberDisplayName={persona.displayName}
        effectivePermissions={persona.permissions}
        onClose={() => setPanel(null)}
        onSummary={setSummary}
        onStatus={reportAgent}
        onVisit={(path) => navigate(path, () => setPanel('assistant'))}
        onNavigate={navigate}
        onModelChange={(name) => notify(msg('已切换模型 · ') + name)}
        onError={(err, message) => {
          if (!(err instanceof LoginRedirect)) notify(message, 'error');
        }}
        onActionConfirmed={(card, actor) => {
          inbox.refresh();
          refreshAssistant((n) => n + 1);
          if (card.status !== 'pending')
            notify(
              card.kind === 'draft_proposal'
                ? '提案已草拟，仍需第二位管理员确认。'
                : '助手操作「' + card.actionLabel + '」已确认执行（审计标记：' + actor + '）。',
            );
        }}
      >
        <div
          className={'fr-shell' + (mini ? ' sidebar-collapsed' : '') + (showStatusBar ? ' with-status' : '')}
          data-fasrun-focus=""
          data-testid="fasrun-portal-shell"
          data-guiding={intro === 'guide' || undefined}
          data-guide-create={(currentPath === '/' && guide.target === '/works/new') || undefined}
          data-mobile={String(isMobile)}
          data-theme={theme}
          data-surface={activeSurface}
          data-toolbar={toolbar}
          data-collapsed={mini}
          onMouseOver={showTip}
          onMouseOut={hideTip}
          onFocus={showTip}
          onBlur={hideTip}
          onClickCapture={() => setTip(null)}
        >
          <header className="topbar">
            <div className="topbar-brand-zone" data-testid="brand-zone">
              {isMobile && (
                <button
                  className="tool-icon-btn"
                  aria-label={msg('打开导航菜单')}
                  type="button"
                  data-testid="mobile-menu-toggle"
                  onClick={() => setDrawerOpen(!drawerOpen)}
                >
                  <Menu size={16} />
                </button>
              )}
              <button
                className="brand-lockup"
                aria-label={`${msg('Fasrun 帆驭')} ${FASRUN_EDITION}`}
                data-shell-tip={
                  `${msg('Fasrun 帆驭')} ${FASRUN_EDITION} ` + (admin ? msg('管理控制台') : msg('个人工作台'))
                }
                data-testid="brand-home-btn"
                type="button"
                onClick={() => navigate(platformOnly ? '/admin/platform/orgs' : '/')}
              >
                <FasrunBrandMark />
                <span className="brand-text-wrap">
                  <span className="brand-wordmark">{msg('Fasrun 帆驭')}</span>
                  <span className="brand-edition-pill">{FASRUN_EDITION}</span>
                </span>
              </button>
            </div>
            {toolbar !== 'none' && toolbar !== 'standard' && (
              <div
                className="works-toolbar"
                data-testid={toolbar + '-toolbar'}
                ref={toolbar === 'library' || toolbar === 'members' ? setToolbarTarget : undefined}
              >
                <strong>
                  {toolbar !== 'members' && currentGroup ? currentGroup.group : msg(toolbarGroups[toolbar])}
                </strong>
                {toolbar === 'members' ? null : section ? (
                  <nav aria-label="知识与工作流" className="knowledge-sections">
                    {(['workflow', 'library'] as const).map((id) => (
                      <button
                        key={id}
                        type="button"
                        className={section === id ? 'works-toolbar-current' : undefined}
                        aria-current={section === id ? 'page' : undefined}
                        onClick={() => {
                          if (section !== id) navigate(id === 'library' ? '/knowledge?tab=library' : '/knowledge');
                        }}
                      >
                        {id === 'workflow' ? msg('工作流') : msg('知识库')}
                      </button>
                    ))}
                  </nav>
                ) : (
                  <span className="works-toolbar-current" aria-current="page">
                    {toolbar === 'works' ? msg('工作管理') : currentPageTitle}
                  </span>
                )}
                {toolbar === 'works' && showCreateWork && (
                  <button
                    type="button"
                    aria-label={msg('发起工作')}
                    data-testid="topbar-create-work"
                    data-shell-tip={msg('发起工作')}
                    data-guide-target={guide.target === '/works/new' || undefined}
                    onClick={handleCreateWork}
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            {notificationsActive && (
              <div className="works-toolbar notifications-heading">
                <h1>{msg('通知')}</h1>
              </div>
            )}
            {!notificationsActive && toolbar === 'standard' && (
              <div className="topbar-inner">
                <div className="topbar-breadcrumb">
                  <span className="breadcrumb-parent" data-testid="scope-switcher-label">
                    {platformOnly ? orgName : orgName + ' / ' + teamName}
                  </span>
                  <span className="breadcrumb-slash">/</span>
                  <strong className="breadcrumb-current">{currentPageTitle}</strong>
                  {admin && !showCreateWork && <span className="role-mini-badge">{msg('只读')}</span>}
                  {shell.dirty && (
                    <span className="draft-pill">
                      <span className="draft-dot" />
                      {msg('未保存草稿')}
                    </span>
                  )}
                </div>
                <div className="topbar-search-wrap">
                  <button
                    type="button"
                    className="search-trigger"
                    data-testid="topbar-search-trigger"
                    aria-label={isMobile ? msg('全局搜索与命令') : undefined}
                    data-shell-tip={msg('全局搜索与命令 ⌘K')}
                    onClick={openSearch}
                  >
                    <Search size={16} />
                    <span className="search-trigger-text">
                      {admin ? msg('搜索工作、节点、策略或命令...') : msg('搜索工作、规格、执行或输入命令...')}
                    </span>
                    <kbd className="kbd-cap">⌘K</kbd>
                  </button>
                </div>
                <div ref={topbarActions} className="topbar-actions">
                  {(!live || (tenantAdmin && persona.permissions.has('work.view'))) && (
                    <div className="fr-anchor" data-popup="health">
                      <button
                        type="button"
                        data-shell-tip={healthLabel}
                        aria-label={healthLabel + ' ' + latency}
                        className={'health-pill ' + health}
                        data-testid="health-trigger"
                        aria-expanded={popup === 'health'}
                        onClick={() => shell.toggle('health')}
                      >
                        <i className={'health-dot ' + health} />
                        <span>{healthLabel}</span>
                        <span className="health-latency">{latency}</span>
                      </button>
                      {popup === 'health' && (
                        <div className="shell-pop">
                          <strong>
                            {admin && 'Fasrun '}
                            {healthLabel} {!live && msg('· 本地巡检')}
                          </strong>
                          {tenantAdmin && (
                            <span>
                              {msg('就绪探测响应时间')} · {latency}
                            </span>
                          )}
                          {!admin &&
                            visibleNodes.map((n, index) => (
                              <span key={n.id}>
                                {n.hostname} ·{' '}
                                {n.status === 'offline' || health === 'offline'
                                  ? msg('离线')
                                  : (n.status === 'busy' ? msg('忙碌') : msg('在线')) +
                                    ' · ' +
                                    (18 + index * 3) +
                                    ' ms'}
                              </span>
                            ))}
                          <button type="button" data-testid="health-check" onClick={inspect}>
                            {msg('一键自检')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {(showCreateWork || (admin && !live)) && (
                    <div
                      className="fr-anchor fr-split"
                      data-popup="quick"
                      data-guide-target={guide.target === '/works/new' || undefined}
                      data-shell-tip={
                        showCreateWork
                          ? undefined
                          : rolePreset === 'operator'
                            ? msg('只读运维角色无发起权限')
                            : msg('只读角色无发起权限')
                      }
                    >
                      <button
                        type="button"
                        disabled={!showCreateWork}
                        className="primary-action-btn"
                        aria-label={admin ? msg('快速发起') : msg('发起工作')}
                        data-testid="topbar-create-work"
                        onClick={handleCreateWork}
                      >
                        <Plus size={15} />
                        <span>{admin ? msg('快速发起') : msg('发起工作')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!showCreateWork}
                        data-testid="quick-actions"
                        className="primary-action-btn"
                        aria-label={msg('更多发起操作')}
                        aria-expanded={popup === 'quick'}
                        onClick={() => shell.toggle('quick')}
                      >
                        <ChevronDown size={14} />
                      </button>
                      {popup === 'quick' && (
                        <div className="shell-pop fr-quick">
                          {quick.map(
                            ([label, hint, path, icon]) =>
                              path && (
                                <button
                                  type="button"
                                  key={path}
                                  disabled={registry.resolvePage(path, navPermissions).status !== 'ok'}
                                  onClick={() => navigate(path)}
                                >
                                  {icon}
                                  <span>
                                    <b>{label}</b>
                                    <small>{hint}</small>
                                  </span>
                                </button>
                              ),
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <span className="topbar-divider" />
                  <button
                    type="button"
                    className="tool-icon-btn"
                    aria-label={assistantLabel}
                    data-shell-tip={assistantLabel}
                    data-testid="topbar-assistant-btn"
                    onClick={() => shell.open('assistant')}
                  >
                    <ShellIcon name="sparkle" size={16} />
                  </button>
                </div>
              </div>
            )}
          </header>
          <TopProgressBar active={shell.busy} />
          {(!isMobile || drawerOpen) && sidebar}
          {drawerOpen && isMobile && (
            <button
              type="button"
              className="fr-mobile-mask"
              aria-label={msg('关闭导航')}
              onClick={() => setDrawerOpen(false)}
            />
          )}
          {tip && !commandPaletteOpen && !dialog && !shortcuts && !panel && (
            <span role="tooltip" className="fr-tip" style={{ top: tip.y, left: tip.x }}>
              {tip.text}
            </span>
          )}
          <div className="fr-body">
            {live && offline && (
              <SystemBanner tone="offline" title={msg('网络已断开')}>
                {msg('请检查网络连接，恢复后再试。')}
              </SystemBanner>
            )}
            {!live && health === 'offline' && (
              <SystemBanner
                tone="offline"
                title={msg('当前离线')}
                action={
                  <button type="button" onClick={inspect}>
                    {msg('重新检查')}
                  </button>
                }
              >
                {msg('节点暂不可用。')}
              </SystemBanner>
            )}
            {showBackupAlertStrip && (
              <SystemBanner
                tone="warning"
                title={msg('平台备份告警')}
                testId="global-backup-alert-banner"
                action={
                  currentPath !== '/admin/platform/backups' ? (
                    <button
                      type="button"
                      data-testid="global-backup-alert-goto"
                      onClick={() => navigate('/admin/platform/backups')}
                    >
                      {msg('查看备份状态')}
                    </button>
                  ) : null
                }
              >
                {msg('WAL 连续归档失败（累计')} {backupReport.status.walArchiveFailedCount}{' '}
                {msg('次），请立即排查 Barman Cloud /\n              SeaweedFS SSE-S3。')}
              </SystemBanner>
            )}
            {!platformOnly && persona.permissions.has('work.view') && (
              <WorkbenchBanner
                key={bannerScope}
                scopeKey={bannerScope}
                summary={counts}
                escalated={
                  live
                    ? (counts?.escalatedTodos ?? 0)
                    : scopedState.todos.filter((t) => t.status === 'pending' && t.escalationLevel > 0).length
                }
                navigate={navigate}
              />
            )}
            <main
              className="app-content-slot"
              key={orgId + teamId}
              onInput={(e) => {
                // The wizard compares the draft with its defaults, including changes made without typing.
                if (
                  currentPath === '/works/new' &&
                  e.target instanceof Element &&
                  e.target.closest('form') &&
                  !e.target.closest('.composer-wizard')
                )
                  markDirty(true);
              }}
            >
              {guideEnabled && (currentPath === '/' || (platformOnly && currentPath === '/admin/platform/orgs')) && (
                <GuideBar guide={guide} />
              )}
              {pure && resolution.status === 'ok' ? (
                <>
                  {admin && (
                    <header className="fr-slot-header" data-fasrun-page-actions="">
                      <h1>{currentPageTitle}</h1>
                      <span>App Shell Content Slot</span>
                      <button type="button" onClick={() => setPure(false)}>
                        {msg('返回业务页面')}
                      </button>
                    </header>
                  )}
                  <section className="fr-blueprint" data-testid="shell-content-slot">
                    {admin ? (
                      <>
                        <div>
                          {[
                            'routeId: ' + resolution.page.id,
                            'mountPath: ' + currentPath,
                            'scope: ' + orgName + ' / ' + teamName,
                            'role: ' + activeScopeRoleSummary,
                            'safePadding: 20px 24px',
                          ].map((label) => (
                            <code key={label}>{label}</code>
                          ))}
                        </div>
                        <strong>
                          {msg('Fasrun 帆驭')} {FASRUN_EDITION} {msg('· 纯空白内容插槽')}
                        </strong>
                        <p>
                          {msg(
                            '业务模块将挂载于此独立插槽内。可在此检查通栏顶栏、侧栏边缘收缩控件、分组导航与底部 32px 状态栏。',
                          )}
                        </p>
                      </>
                    ) : (
                      <>
                        <strong>
                          {msg('内容插槽 ·')} {teamName} / {currentPageTitle}
                        </strong>
                        <p>{msg('当前框架处于「无内容」纯净模式，可直接体验顶栏与侧栏的全局交互。')}</p>
                        <button type="button" onClick={() => setPure(false)}>
                          {msg('返回业务页面')}
                        </button>
                      </>
                    )}
                  </section>
                </>
              ) : (
                <KnowledgeSection.Provider key={section} value={section}>
                  <PageToolbar.Provider
                    value={
                      (toolbar === 'library' || toolbar === 'members') && toolbarTarget && !scopePending
                        ? ({ label, onClick, disabled }) =>
                            createPortal(
                              <button
                                type="button"
                                data-testid="toolbar-create"
                                aria-label={label}
                                data-shell-tip={label}
                                onClick={onClick}
                                disabled={disabled}
                              >
                                <Plus size={16} aria-hidden="true" />
                              </button>,
                              toolbarTarget,
                            )
                        : null
                    }
                  >
                    {scopePending && <PageSkeleton path={currentPath} />}
                    <div className="fr-content" ref={settingsRoot} hidden={scopePending}>
                      {agentActive && <AgentPage onSearch={openSearch} />}
                      {agentActive ? null : live && currentPath === '/settings' && resolution.status === 'ok' ? (
                        <ProfileCenter
                          {...profileProps}
                          key={JSON.stringify([orgId, persona.memberId])}
                          full
                          close={() => navigate(settingsReturn.current)}
                          switchView={(tab) =>
                            navigate(settingsReturn.current, () => {
                              setSettingsTab(tab);
                              shell.open('profile');
                            })
                          }
                        />
                      ) : live && currentPath === '/search' && resolution.status === 'ok' && !platformOnly ? (
                        <SearchResultsPage
                          key={[orgId, teamId, searchQuery].join('/')}
                          state={scopedState}
                          actions={actions}
                          initialQuery={searchQuery}
                          onBack={() => navigate(searchReturn.current)}
                          onNavigate={navigate}
                        />
                      ) : live && currentPath === '/about' ? (
                        <LiveAbout key={orgId} home={() => navigate(platformOnly ? '/admin/platform/orgs' : '/')} />
                      ) : live && !platformOnly && livePaths.includes(currentPath) ? (
                        <TenantPage
                          assistantRevision={assistantRevision}
                          {...(local?.wizard || retainedDraft ? { wizard: local?.wizard ?? retainedDraft! } : {})}
                          rememberWizard={rememberWizard}
                          startWizard={startWizard}
                          openAssistant={() => shell.open('assistant')}
                          onOpenQuickCreate={canQuickCreate ? handleCreateWork : undefined}
                          key={
                            isWorkPage(currentPath)
                              ? JSON.stringify([orgId, teamId, persona.memberId, '/works'])
                              : currentPath === '/todos' || currentPath === '/machines'
                                ? JSON.stringify([orgId, teamId, persona.memberId, currentPath])
                                : [orgId, teamId, currentPath, selectedWorkId, destinationQuery].join('/')
                          }
                          session={authSession}
                          path={currentPath}
                          workId={selectedWorkId}
                          syncBrowserUrl={syncBrowserUrl}
                          workTab={selectedWorkTab}
                          destinationQuery={destinationQuery}
                          navigate={navigate}
                          openConnections={() => openSettings('connections')}
                          inbox={inbox}
                          notify={notify}
                          onSummary={setSummary}
                          onHomeReady={onHomeReady}
                          onDirtyChange={markDirty}
                          openWork={(id, tab = 'spec', runId) => {
                            markDirty(false);
                            const params = new URLSearchParams({ work: id, tab });
                            if (runId) params.set('run', runId);
                            navigate('/works/detail?' + params.toString());
                          }}
                        />
                      ) : authSession &&
                        admin &&
                        (!showAdminEntry || !adminNavItems.some((item) => item.path === currentPath)) ? (
                        <section role="alert" data-testid="page-forbidden">
                          {msg('无权限访问')}
                        </section>
                      ) : tenantAdmin &&
                        (bindings.loading ||
                          (missingRuntime &&
                            !runtimeSource.snapshot &&
                            !runtimeSource.failed &&
                            persona.permissions.has('work.view'))) ? (
                        <PageSkeleton path={currentPath} />
                      ) : tenantAdmin && (bindings.loadFailed || missingRuntime) ? (
                        <section role="alert">
                          <p>{msg('当前页面暂不可用')}</p>
                          <button
                            type="button"
                            onClick={() => {
                              if (bindings.loadFailed) bindings.refresh();
                              if (missingRuntime) void runtimeSource.refresh();
                            }}
                          >
                            {msg('重试')}
                          </button>
                        </section>
                      ) : live && !admin && currentPath !== '/settings' ? (
                        <section>
                          <h1>{msg('当前页面暂不可用')}</h1>
                          <button type="button" onClick={() => navigate(platformOnly ? '/admin/platform/orgs' : '/')}>
                            {platformOnly ? '返回平台管理台' : msg('返回工作台')}
                          </button>
                        </section>
                      ) : resolution.status === 'ok' ? (
                        toolbar === 'members' ? (
                          <MemberToolbar.Provider
                            value={toolbarTarget ? (tabs) => createPortal(tabs, toolbarTarget) : null}
                          >
                            {resolution.page.render(ctx)}
                          </MemberToolbar.Provider>
                        ) : (
                          resolution.page.render(ctx)
                        )
                      ) : resolution.status === 'forbidden' ? (
                        <section role="alert" data-testid="page-forbidden">
                          <h1>{msg('无权限访问')}</h1>
                          <p>
                            {msg('当前角色缺少访问「')}
                            {resolution.page.title}
                            {msg('」所需的权限。')}
                          </p>
                        </section>
                      ) : platformOnly ? (
                        <section role="alert">{msg('无权限访问')}</section>
                      ) : (
                        <WorkbenchHomePage
                          memberId={persona.memberId}
                          cards={homeCards}
                          onOpenWork={(id, tab) => orchestrationActions.onOpenWorkDetail(id, tab)}
                          onOpenQuickCreate={showCreateWork ? handleCreateWork : undefined}
                          memberName={persona.displayName}
                          getRun={(id) =>
                            getHomeRun(
                              id,
                              persona.permissions.has('cost.view') && persona.permissions.has('insight.usage_view'),
                            )
                          }
                          onDirtyChange={markDirty}
                          state={scopedState}
                          actions={actions}
                          onNavigate={navigate}
                        />
                      )}
                    </div>
                  </PageToolbar.Provider>
                </KnowledgeSection.Provider>
              )}
            </main>
          </div>
          {showStatusBar && (
            <StatusBar
              key={'status' + orgId + teamId}
              shell={shell}
              state={scopedState}
              orchestration={scopedOrchestration}
              environment={scopedEnvironment}
              permissions={navPermissions}
              budget={budget}
              {...(tenantAdmin
                ? { source: { runtime, summary: counts, refresh: runtimeSource.refresh, percent: menuQuota?.percent } }
                : {})}
              scope={() => {
                if (isMobile) setDrawerOpen(true);
                shell.toggle('workspace');
              }}
            />
          )}
          {panel === 'profile' && (
            <ProfileCenter
              {...profileProps}
              key={JSON.stringify([orgId, persona.memberId])}
              close={dismiss}
              {...(!live ? { switchView: openSettings } : {})}
            />
          )}
          {panel === 'quota' && !platformOnly && (
            <QuotaDrawer
              admin={admin}
              online={onlineNodeCount}
              total={total}
              budget={quotaRow ?? budget}
              close={dismiss}
              {...(live && (!admin || quotaRow)
                ? {
                    scope: quotaRow?.policy.scopeType === 'organization' ? orgName : teamName,
                    percent: menuQuota?.percent,
                  }
                : {})}
            />
          )}
          {panel === 'notifications' && !platformOnly && (
            <NotificationDrawer
              admin={admin || !!authSession?.roles.includes('org_admin') || rolePreset === 'org_admin'}
              loading={live && inbox.loading}
              {...(live
                ? {
                    error: inbox.error,
                    counts: inbox.counts,
                    more: inbox.loadMore,
                    readAll: (category) => void inbox.markAll(category),
                    filterList: inbox.filterList,
                  }
                : {})}
              change={(id, action) => {
                if (live) void inbox.change(id, action);
                else changePreviewNotification(id, action);
              }}
              state={live ? inbox : scopedState}
              busy={live && (inbox.busy || inbox.loading)}
              retry={live && inbox.loadFailed && !inbox.loginRequired ? inbox.refresh : undefined}
              login={live && inbox.loginRequired ? loginWithDraft : undefined}
              canVisit={live ? authSession.permissions.includes('work.view') : undefined}
              close={dismiss}
              navigate={navigate}
              visit={(id) => {
                if (live && syncBrowserUrl) {
                  const url = new URL(window.location.href);
                  url.searchParams.set('work', id);
                  window.history.replaceState(null, '', url);
                }
                orchestrationActions.onOpenWorkDetail(id);
              }}
              read={(ids) => {
                if (live) {
                  if (ids[0]) void inbox.change(ids[0], 'read');
                  return;
                }
                const now = new Date().toISOString();
                setAllNotifications((prev) =>
                  prev.map((n) => (ids.includes(n.id) && !n.readAt ? { ...n, readAt: now } : n)),
                );
                toast({
                  id: 'read',
                  tone: 'success',
                  message: msg('已读 ') + ids.length + msg(' 条通知'),
                  undo: () =>
                    setAllNotifications((prev) =>
                      prev.map((n) => (ids.includes(n.id) && n.readAt === now ? { ...n, readAt: null } : n)),
                    ),
                });
              }}
            />
          )}
          {live && expiring && (
            <SessionWarning
              saved={!!(readWizard(draftScope, quickKey) ?? readWizard(draftScope))}
              close={() => {
                dismissSessionWarning();
                setExpiring(false);
              }}
              login={loginWithDraft}
            />
          )}
          {helpOpen && (
            <UsageGuide
              hasWorkbench={!platformOnly && (!live || !!authSession?.permissions.includes('work.view'))}
              close={() => showUsage(false)}
              act={(path) => {
                showUsage(false);
                if (path === 'search') setCommandPaletteOpen(true);
                else if (path === 'assistant') shell.open('assistant');
                else navigate(path);
              }}
            />
          )}
          {guideEnabled && !helpOpen && intro && (
            <GettingStarted
              guide={guide}
              orgName={orgName}
              close={closeGuide}
              navigate={(path) => {
                if (path === '/settings') {
                  setSettingsTab('notifications');
                  shell.open('profile');
                  guide.setMode('mini');
                } else if (path === '/works/new' && canQuickCreate) {
                  handleCreateWork();
                  guide.setMode('mini');
                } else
                  navigate(path, () => {
                    if (window.matchMedia('(max-width: 1180px)').matches) guide.setMode('mini');
                  });
              }}
            />
          )}
          {shortcuts && (
            <ConfirmDialog
              title={msg('快捷键一览')}
              confirmLabel={msg('知道了')}
              onClose={() => setShortcuts(false)}
              onConfirm={() => setShortcuts(false)}
            >
              <p>{msg('⌘ / Ctrl + K 全局命令面板')}</p>
              <p>{msg('⌘ / Ctrl + \\ 折展侧栏')}</p>
              <p>{msg('⌘ / Ctrl + J AI 助手')}</p>
              {canQuickCreate && (
                <>
                  <p>C 快捷发起工作</p>
                  <p>⌘↵ 快捷弹窗直接提交</p>
                </>
              )}
              <p>{msg('? 快捷键一览')}</p>
              <p>{msg('Esc 关闭当前浮层')}</p>
            </ConfirmDialog>
          )}
          {dialog && live && currentPath === '/works/new' && dialog.title === msg('未保存草稿') ? (
            <WizardLeaveDialog
              resume={() => setDialog(null)}
              leave={(keep) => {
                const draft = wizardSnapshot.current;
                if (keep && !draft) return;
                persistWizard(draftScope, keep ? draft : undefined);
                setRetained(keep && draft ? { scope: draftScope, draft } : undefined);
                setDialog(null);
                dialog.run();
                if (keep) notify('草稿已保留，本次会话中再次新建工作可继续编辑。');
              }}
            />
          ) : (
            dialog && (
              <ConfirmDialog
                testId="shell-confirm"
                title={dialog.title}
                confirmLabel={dialog.confirmLabel}
                {...(dialog.word ? { word: dialog.word } : {})}
                onClose={() => setDialog(null)}
                onConfirm={() => {
                  setDialog(null);
                  dialog.run();
                }}
              >
                <p>{dialog.message}</p>
              </ConfirmDialog>
            )
          )}
          {live && showCreateWork && local?.open && (
            <QuickComposer
              session={authSession}
              key={draftScope}
              seed={local.draft}
              remember={(draft) => {
                quickSnapshot.current = draft;
              }}
              connectRepo={() => navigate('/repos', () => setComposer(undefined))}
              close={(draft) => {
                clearQuick();
                setComposer({
                  scope: draftScope,
                  open: false,
                  ...(draft ? { draft } : {}),
                  ...(local.wizard ? { wizard: local.wizard } : {}),
                });
              }}
              expand={(wizard) => navigate('/works/new', () => setComposer({ scope: draftScope, open: false, wizard }))}
              created={(id, stay) => {
                clearQuick();
                setComposer({
                  scope: draftScope,
                  open: stay,
                  ...(local.wizard ? { wizard: local.wizard } : {}),
                });
                inbox.refresh();
                shell.toast({
                  id: 'work-created-' + id,
                  tone: 'success',
                  duration: 8000,
                  message: '工作已创建',
                  action: {
                    label: '查看工作 ↗',
                    run: () =>
                      navigate('/works/detail?work=' + encodeURIComponent(id), () => {
                        // A previous success can still be visible while the next draft is being written.
                        const next = quickSnapshot.current;
                        clearQuick();
                        setComposer((prev) =>
                          prev?.open && prev.scope === draftScope
                            ? { ...prev, open: false, ...(next?.goal || next?.title ? { draft: next } : {}) }
                            : prev,
                        );
                      }),
                  },
                });
              }}
            />
          )}
          <ToastStack
            items={shell.toasts}
            onDismiss={(id) => shell.setToasts((prev) => prev.filter((t) => t.id !== id))}
          />
          <CommandPaletteModal
            open={commandPaletteOpen}
            commands={commands}
            state={
              platformOnly
                ? { ...scopedState, searchCorpus: [], todos: [], recentSearch: { recentQueries: [], recentVisits: [] } }
                : scopedState
            }
            actions={actions}
            canCreateWork={showCreateWork && !canQuickCreate}
            onClose={() => setCommandPaletteOpen(false)}
            onNavigate={navigate}
            onSubmitFullSearch={(q) => {
              setSearchQuery(q);
              navigate('/search?q=' + encodeURIComponent(q));
            }}
            onCreateWork={handleCreateWork}
          />

          <ContextAssistantDrawer
            open={panel === 'assistant' && !agentActive}
            currentPageTitle={currentPageTitle}
            onClose={() => setPanel(null)}
            onExpandToPage={() => navigate('/agent')}
          />
        </div>
      </AssistantBridge>
    </FasrunThemeProvider>
  );
}

function SessionWarning({ login, close, saved }: { login: () => void; close: () => void; saved: boolean }) {
  const locale = useFasrunLocale();
  const [title, body, relogin, defer, dismiss] =
    locale === 'en'
      ? [
          'Your session is expiring',
          saved
            ? 'Your work draft has been saved. You will return to this page after signing in.'
            : 'Sign in again to return to this page. Copy any unsaved changes first.',
          'Sign in again',
          'Stay here',
          'Close',
        ]
      : locale === 'zh-TW'
        ? [
            '登入工作階段即將到期',
            saved ? '已暫存工作草稿。重新登入後會返回此頁。' : '重新登入後會返回此頁。如有未儲存的內容，請先複製。',
            '立即重新登入',
            '暫不跳轉',
            '關閉',
          ]
        : [
            '登录会话即将过期',
            saved ? '工作草稿已暂存，重新登录后将返回此页。' : '重新登录后将返回此页。如有未保存的内容，请先复制。',
            '立即重新登录',
            '暂不跳转',
            '关闭',
          ];
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      className="fr-dialog fr-session-warning"
      ref={ref}
      aria-labelledby="session-warning"
      aria-describedby="session-warning-body"
      onCancel={close}
    >
      <header>
        <Clock size={20} aria-hidden="true" />
        <strong id="session-warning">{title}</strong>
        <Button iconOnly variant="ghost" className="fr-dialog-close" aria-label={dismiss} onClick={close}>
          <X size={16} />
        </Button>
      </header>
      <div className="fr-overlay-content" id="session-warning-body">
        {body}
      </div>
      <footer>
        <Button onClick={close}>{defer}</Button>
        <Button variant="primary" onClick={login}>
          {relogin}
        </Button>
      </footer>
    </dialog>
  );
}
