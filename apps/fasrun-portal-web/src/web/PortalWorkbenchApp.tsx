import { VariableLibrary } from '@fasrun/plugin-connect-web';
import { ConfigBundlePanel } from '@fasrun/plugin-governance-web';
import { DeliveryFailures, NotificationRoutingPanel } from '@fasrun/plugin-identity-web';
import { WorkflowStudio } from '@fasrun/plugin-workflow-react';
import { workflowStudioApi } from './api/portal-api.js';
import { AssistantPersonaSettings } from './AssistantPersonaSettings.js';
import { executionRedirect } from '../execution-redirect.js';
import { workTracePath } from '@fasrun/plugin-orchestration-web';
import { MemberSearchOnly } from '@fasrun/ui';
import { ScreenWatermark } from './shell/ScreenWatermark.js';
import { broadcastScopes, useScopeSync } from './shell/scope-sync.js';
import { defaultWatermark } from '@fasrun/plugin-identity-common';
import { managedTeams, managesOrg } from '../config-scope.js';
import { configWindow, navigationPermissions, orgPages, teamPages } from './config-window.js';
import { LivePlatformPage, usePlatformBackup } from './LivePlatformPage.js';
import { ScopeLogo, ConfigEntry, ConfigCenterLayout } from './shell/ConfigCenterLayout.js';
import { currentUserName } from './member-display.js';
import { useAdminRuntime } from './api/use-admin-runtime.js';
import { AssistantBridge, AgentEntry, AgentPage, type AgentState } from './shell/AgentPage.js';
import { createPortal } from 'react-dom';
import { Dialog, SlideOverDrawer, PageToolbar, useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
import { WorkbenchBanner } from './shell/WorkbenchBanner.js';
import { preferenceKey, readTheme, storePreference } from './shell/language.js';
import { PortalLanguage } from './shell/PortalLanguage.js';
// B1 Portal Application Chrome assembling all 9 built-in frontend plugins (entry, identity, orchestration, insight, environment, spec, knowledge, governance, connect) (SF-8 T011, D-9, TC-UI-006).
import type { PortalAuthSession } from '../auth.js';
import { type PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './shell/shell.css';
import { dismissSessionWarning, sessionWarning, LoginRedirect, ScopeChanged, redirectToLogin } from './api/login.js';
import { PageSkeleton } from './shell/PageSkeleton.js';
import { QuickComposer, quickKey, WizardLeaveDialog, type Draft, readWizard, persistWizard } from './WorkComposer.js';
import { TenantPage, useTenantNotifications, useAdminBindings, isWorkPage } from './TenantPage.js';
import { GettingStarted, GuideBar, UsageGuide, useGettingStarted, useGuideFacts } from './shell/GettingStarted.js';
import {
  platformApi,
  memberApi,
  adminApi,
  organizationApi,
  portalApi,
  scopeChangedMessage,
  scopedStreamUrl,
  createAssistantClient,
  livePaths,
  type WorkbenchSummary,
} from './api/portal-api.js';
import { useShell } from './shell/use-shell.js';
import { ProfileCenter, useNotificationNavigation } from './shell/ProfileCenter.js';
import { NotificationDrawer, QuotaDrawer } from './shell/details.js';
import {
  SafeFilterBar,
  AppShellContext,
  ScopeModelContext,
  type AppShell,
  type ScopeModel,
  createFrontendAppRegistry,
  groupShellNav,
} from '@fasrun/frontend-app';
import {
  createFrontendPlugin,
  createNavItemExtension,
  createPageExtension,
  type FrontendRuntimeContext,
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
import { createGovernanceWebPlugin, XINGHE_BUDGET_POLICIES } from '@fasrun/plugin-governance-web';
import type { PlatformBackupHealthReport } from '@fasrun/plugin-identity-common';
import {
  AboutFasrunPage,
  createIdentityWebPlugin,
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
  KnowledgeRouteProvider,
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
  Badge,
  Button,
  Clock,
  ConfirmDialog,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Plus,
  Settings,
  Bell,
  FasrunConfigProvider,
  formatCostDisplay,
  Menu,
  Search,
  ShellIcon,
  Tooltip,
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

// Display priority only. Permissions and the profile's full role list stay scope-based.
const accountRolePriority = [
  'platform_admin',
  'org_admin',
  'security_admin',
  'budget_admin',
  'env_template_admin',
  'team_lead',
  'operator',
  'platform_auditor',
  'org_auditor',
  'merge_approver',
  'requirement_reviewer',
  'design_reviewer',
  'machine_owner',
  'member',
  'viewer',
] as const satisfies readonly (keyof typeof ROLE_LABELS_ZH)[];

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
      'schedule.dispatch',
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
      'schedule.dispatch',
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
      'plugin.request',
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
    permissions: new Set(['work.view', 'observe.view', 'node.view', 'schedule.dispatch', 'platform.backup_view']),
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

function WorkbenchProviders({
  app,
  scope,
  theme,
  searchOnly,
  children,
}: PropsWithChildren<{ app: AppShell; scope: ScopeModel; theme: ResolvedTheme; searchOnly: boolean }>) {
  const [question, ask] = useState<{ message: string; resolve: (yes: boolean) => void }>();
  const confirm = (message: string) =>
    new Promise<boolean>((resolve) => {
      ask((previous) => {
        if (previous) {
          resolve(false);
          return previous;
        }
        return { message, resolve };
      });
    });
  const answer = (ok: boolean) => {
    question?.resolve(ok);
    ask(undefined);
  };
  return (
    <MemberSearchOnly.Provider value={searchOnly}>
      <FasrunConfigProvider theme={theme}>
        <AppShellContext.Provider value={{ ...app, confirm }}>
          {question && (
            <ConfirmDialog
              title="确认操作"
              confirmLabel="确认"
              onClose={() => answer(false)}
              onConfirm={() => answer(true)}
            >
              <p>{question.message}</p>
            </ConfirmDialog>
          )}
          <ScopeModelContext.Provider value={scope}>{children}</ScopeModelContext.Provider>
        </AppShellContext.Provider>
      </FasrunConfigProvider>
    </MemberSearchOnly.Provider>
  );
}

export function PortalWorkbenchApp(props: PortalWorkbenchAppProps) {
  return (
    <PortalLanguage key={preferenceKey(props.authSession)} account={preferenceKey(props.authSession)}>
      <Workspace {...props} />
    </PortalLanguage>
  );
}
// Reuse the registered adapter page and its permission checks for inbox links.
const toolbarGroups = { works: '工作', library: '库', insights: '洞察' } as const;

function toolbarFor(path: string) {
  if (['/', '/todos', '/agent', '/search', '/insights/analytics'].includes(path)) return 'none';
  if (path === '/works') return 'works';
  if (['/specs', '/knowledge', '/repos', '/machines'].includes(path)) return 'library';
  if (['/insights/costs', '/insights/activity'].includes(path)) return 'insights';
  return 'standard';
}

function workspaceRoute(path: string) {
  if (path === '/costs') return '/insights/costs';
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

function Workspace({
  initialPath = '/',
  initialDirty = false,
  healthStatus,
  initialTheme = 'light',
  initialOrgId,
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
  const [updatedScopes, setUpdatedScopes] = useState<{
    session: PortalAuthSession;
    scopes: PortalAuthSession['scopes'];
  }>();
  const portalScopes =
    (updatedScopes && updatedScopes.session === authSession ? updatedScopes.scopes : undefined) ??
    authSession?.scopes ??
    XINGHE_PORTAL_SCOPES;
  // The shell always retains the authenticated workbench. Configuration pages
  // project a separate, immutable scope from the route and refreshed grants.
  const [orgId, setOrgId] = useState(authSession?.orgId ?? initialOrgId ?? XINGHE_ORG_MAIN_ID);
  const [teamId, setTeamId] = useState<string | null>(authSession ? authSession.teamId : initialTeamId);
  const [redirect] = useState(() =>
    executionRedirect(initialPath + (syncBrowserUrl && !initialPath.includes('?') ? window.location.search : '')),
  );
  useEffect(() => {
    if (redirect && syncBrowserUrl) window.history.replaceState(null, '', redirect);
  }, [redirect, syncBrowserUrl]);
  const [target, setTarget] = useState({
    path: redirect?.split('?')[0] ?? initialPath.split('?')[0] ?? '/',
    org: initialPath.startsWith('/admin/') ? (initialOrgId ?? orgId) : orgId,
    team: initialTeamId,
  });
  const center = useMemo(
    () =>
      configWindow(
        authSession && portalScopes !== authSession.scopes ? { ...authSession, scopes: portalScopes } : authSession,
        workspaceRoute(target.path),
        target.org,
        target.team ?? teamId,
        rolePreset,
      ),
    [authSession, portalScopes, target, teamId, rolePreset],
  );
  const admin = center.surface !== 'workbench';
  const teamAdmin = center.surface === 'team-admin';
  const platformAdmin = center.surface === 'platform-admin';
  const standalone = center.purePlatform && admin;
  const currentPath = center.route.replace('/admin/team/', '/admin/');
  const workbenchTeams = center.session?.scopes.workbenchScopes.find((o) => o.orgId === center.orgId)?.teams;
  // Audit metadata does not authorize a workbench or a general team session.
  const auditOnly =
    teamAdmin &&
    !!center.team &&
    center.roles.includes('org_auditor') &&
    !center.team.roles.some((role) => role !== 'org_auditor') &&
    !workbenchTeams?.some((t) => t.teamId === center.team?.teamId);
  const tenantAdmin =
    live && admin && !platformAdmin && center.valid && !center.chooseTeam && !center.operatorDirectory;
  // Team information has a scoped endpoint and needs no dispatch, trace or directory data.
  const adminSession =
    tenantAdmin &&
    !auditOnly &&
    ![
      '/admin/info',
      '/admin/user-groups',
      '/admin/organization',
      '/admin/timezone',
      '/admin/member-security',
      '/admin/watermark',
      '/admin/mail',
      '/admin/sms',
      '/admin/roles',
      '/admin/credentials',
    ].includes(currentPath)
      ? center.session
      : undefined;
  const runtimeSource = useAdminRuntime(
    [
      '/admin/workflows',
      '/admin/variables',
      '/admin/notifications',
      '/admin/ai-employees',
      '/admin/config-migration',
      '/admin/execution-policy',
      '/admin/execution-governance',
      '/admin/budgets',
      '/admin/proactive',
      '/admin/proactive-governance',
    ].includes(currentPath)
      ? undefined
      : adminSession,
  );
  const runtime = runtimeSource.snapshot?.runtime;
  const lists = runtimeSource.snapshot?.lists;
  useEffect(() => {
    if (!syncBrowserUrl || !admin) return;
    const params = new URLSearchParams(window.location.search);
    if (center.team) params.set('team', center.team.teamId);
    else if (live && !(center.route === '/admin/integrations' && params.get('open') === 'alert')) params.delete('team');
    if (platformAdmin) params.delete('org');
    else if (center.orgId !== orgId) params.set('org', center.orgId);
    const next = center.route + (params.size ? '?' + params.toString() : '');
    if (next !== location.pathname + location.search) window.history.replaceState(null, '', next);
  }, [syncBrowserUrl, admin, center, orgId, platformAdmin, live]);
  const [summary, setSummary] = useState<WorkbenchSummary>();
  const guideEnabled = live && !admin && authSession.permissions.includes('work.view');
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
  const activeOrgScope = useMemo(
    () =>
      portalScopes.workbenchScopes.find((o) => o.orgId === orgId) ??
      portalScopes.adminScopes.find((o) => o.orgId === orgId),
    [orgId, portalScopes],
  );
  const displayScope = admin
    ? (portalScopes.adminScopes.find((o) => o.orgId === center.orgId) ??
      portalScopes.workbenchScopes.find((o) => o.orgId === center.orgId))
    : activeOrgScope;
  const persona = authSession
    ? {
        memberId: authSession.user.memberId,
        displayName: currentUserName(authSession.user, displayScope?.memberName),
        email: authSession.user.email,
        roleSummary: formatRoleListZh(authSession.roles),
        permissions: new Set(authSession.permissions),
        hasTeamRole: !!authSession.teamId,
      }
    : ROLE_PERSONAS[rolePreset];

  const [pure, setPure] = useState(previewSlot);
  const [destinationQuery, setDestinationQuery] = useState((redirect ?? initialPath).split('?')[1] ?? '');
  const [destinationRevision, setDestinationRevision] = useState(0);
  const [revision, setRevision] = useState<Record<string, number>>({});
  const [theme, setTheme] = useState<ResolvedTheme>(() => readTheme(preferenceKey(authSession), initialTheme));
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
  const previousDemoRole = useRef(demoRole);
  useEffect(() => {
    const previous = previousDemoRole.current;
    previousDemoRole.current = demoRole;
    if (!authSession && currentPath === '/insights/costs' && previous !== demoRole && demoRole === 'member') {
      toast({ id: 'budget-readonly', tone: 'info', message: msg('已切换为「普通成员」（团队预算只读）') });
    }
  }, [authSession, currentPath, demoRole, msg, toast]);
  const notificationNavigation = useNotificationNavigation(JSON.stringify([orgId, persona.memberId]), live, notify);
  const navigateOnNotificationClick = notificationNavigation.enabled;
  const inbox = useTenantNotifications(
    standalone ? undefined : authSession,
    currentPath,
    panel === 'notifications',
    notify,
    toast,
    navigateOnNotificationClick,
  );
  const [tip, setTip] = useState<{ text: string; anchor: HTMLElement; placement: 'right' | 'bottom' } | null>(null);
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
  const toolbar = admin ? 'none' : toolbarFor(currentPath);
  const knowledgeQuery =
    currentPath === '/knowledge'
      ? new URLSearchParams(syncBrowserUrl && typeof window !== 'undefined' ? window.location.search : destinationQuery)
      : undefined;
  const documentId = knowledgeQuery?.get('document') ?? null;
  const section = !knowledgeQuery
    ? undefined
    : documentId !== null || ['library', 'guidelines'].includes(knowledgeQuery.get('tab') ?? '')
      ? 'library'
      : 'workflow';
  const [workTabsTarget, setWorkTabsTarget] = useState<HTMLElement | null>(null);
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
      if (
        (standalone && event.key !== 'Escape') ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('.wc-dialog')
      )
        return;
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
      if (standalone || dialog || shortcuts) return;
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
    standalone,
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

  const accountRoles: readonly (keyof typeof ROLE_LABELS_ZH)[] = authSession
    ? admin
      ? center.roles
      : authSession.roles
    : [rolePreset];
  const accountRole = accountRolePriority.find((code) => accountRoles.includes(code));
  const activeScopeRoleSummary = roleSummary
    .split(' · ')
    .map((part) => part.split(' / ').map(msg).join(' / '))
    .join(' · ');
  const orgName = activeOrgScope?.name ?? authSession?.orgName ?? '星河科技';
  const teamName = activeTeamScope?.name ?? msg('全部团队');
  const dataOrgId = admin ? center.orgId : orgId;
  const policies = [...portalScopes.workbenchScopes, ...portalScopes.adminScopes].filter(
    (o) => o.orgId === orgId || o.orgId === dataOrgId,
  );
  const idle = Math.min(...policies.map((o) => o.memberSecurity?.idleMinutes ?? Infinity));
  const duration = Math.min(...policies.map((o) => o.memberSecurity?.durationHours ?? Infinity));
  useEffect(() => {
    if (!live || (!Number.isFinite(idle) && !Number.isFinite(duration))) return;
    let last = 0,
      timer: number | undefined,
      disposed = false;
    const headers = { 'x-fasrun-expected-org-id': dataOrgId };
    const verify = async (activity: boolean) => {
      try {
        const response = await fetch(activity ? '/auth/activity' : '/auth/session', {
          method: activity ? 'POST' : 'GET',
          headers,
          cache: 'no-store',
        });
        if (!disposed && response.status === 401) window.location.reload();
      } catch {
        /* Recheck after a transient network failure. */
      }
    };
    const reset = (retry = false) => {
      if (!Number.isFinite(idle)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => {
          void verify(false);
          reset(true);
        },
        retry ? 15000 : Math.min(idle * 60000, 2147483647),
      );
    };
    const record = () => {
      reset();
      if (Date.now() - last >= 10000) {
        last = Date.now();
        void verify(true);
      }
    };
    reset();
    const events = ['pointerdown', 'keydown', 'scroll', 'pointermove'];
    for (const event of events) window.addEventListener(event, record, true);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, record, true);
    };
  }, [live, idle, duration, dataOrgId]);
  const dataTeamId = admin ? (center.team?.teamId ?? null) : teamId;
  const dataOrgName = admin ? (center.session?.orgName ?? orgName) : orgName;
  const dataTeamName = admin ? (center.team?.name ?? msg('全部团队')) : teamName;
  useEffect(() => {
    if (!admin || standalone || !live || !authSession.permissions.includes('work.view')) return;
    const controller = new AbortController();
    const update = () => {
      if (!document.hidden)
        void portalApi
          .summary(controller.signal)
          .then((next) => {
            if (!controller.signal.aborted) setSummary(next);
          })
          .catch(() => undefined);
    };
    update();
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange', update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [admin, standalone, live, authSession]);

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
          (node) => node.orgId === orgId && (teamId === null || !node.teamIds.length || node.teamIds.includes(teamId)),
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
      navigateOnNotificationClick,
      nodes,
      repos,
      ...(authSession && !standalone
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
    navigateOnNotificationClick,
    recentSearch,
    authSession,
    standalone,
  ]);

  // Scoped Orchestration snapshot (B3/B4/B5/B6/C1)
  const scopedOrchestration = useMemo<OrchestrationStateSnapshot>(
    () => ({
      orgId: dataOrgId,
      orgName: dataOrgName,
      teamId: dataTeamId,
      teamName: dataTeamName,
      works: allDetailedWorks.filter((w) => w.orgId === dataOrgId && (dataTeamId === null || w.teamId === dataTeamId)),
      executions: allExecutions.filter(
        (e) => e.orgId === dataOrgId && (dataTeamId === null || e.teamId === dataTeamId),
      ),
      dispatchQueue: authSession
        ? (runtime?.dispatchQueue ?? [])
        : allDispatchQueue.filter((q) => q.orgId === dataOrgId && (dataTeamId === null || q.teamId === dataTeamId)),
      budgetReleases: authSession
        ? (runtime?.budgetReleases ?? [])
        : allBudgetReleases.filter((b) => b.orgId === dataOrgId && (dataTeamId === null || b.teamId === dataTeamId)),
      escalations: authSession
        ? (runtime?.escalations ?? [])
        : XINGHE_ESCALATIONS.filter((e) => e.orgId === dataOrgId && (dataTeamId === null || e.teamId === dataTeamId)),
      teamBacklogs: authSession
        ? (runtime?.teamBacklogs ?? [])
        : XINGHE_TEAM_BACKLOGS.filter((b) => b.orgId === dataOrgId && (dataTeamId === null || b.teamId === dataTeamId)),
    }),
    [
      dataOrgId,
      dataOrgName,
      dataTeamId,
      dataTeamName,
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
      orgId: dataOrgId,
      orgName: dataOrgName,
      teamId: dataTeamId,
      teamName: dataTeamName,
      traces: authSession
        ? []
        : XINGHE_OBSERVABLE_TRACES.filter(
            (t) => t.orgId === dataOrgId && (dataTeamId === null || t.teamId === dataTeamId),
          ),
    }),
    [dataOrgId, dataOrgName, dataTeamId, dataTeamName],
  );

  // Scoped Environment Nodes snapshot (C3)
  const scopedEnvironment = useMemo<EnvironmentNodesStateSnapshot>(
    () => ({
      orgId: dataOrgId,
      orgName: dataOrgName,
      teamId: dataTeamId,
      teamName: dataTeamName,
      ...(authSession?.controlPlane ? { controlPlane: authSession.controlPlane } : {}),
      versionPolicy: authSession
        ? (runtime?.versionPolicy ?? { minSupportedVersion: '—', maxSupportedVersion: '—' })
        : XINGHE_NODE_VERSION_POLICY,
      nodes: authSession
        ? (runtime?.nodes ?? [])
        : XINGHE_MANAGED_NODES.filter(
            (n) => n.orgId === dataOrgId && (dataTeamId === null || n.teamIds.includes(dataTeamId)),
          ),
    }),
    [dataOrgId, dataOrgName, dataTeamId, dataTeamName, authSession, runtime],
  );

  const navigate = useCallback(
    (nextPath: string, afterNavigation?: () => void) => {
      const absolute = nextPath.startsWith('/') ? nextPath : '/' + nextPath;
      const [route = '', query] = (executionRedirect(absolute) ?? absolute).split('?');
      const normalized = workspaceRoute(route.replace('/admin/team/', '/admin/'));
      const incoming = new URLSearchParams(query);
      guard(() => {
        setPure(false);
        if (normalized === '/search' && currentPath !== '/search') {
          searchReturn.current = syncBrowserUrl ? window.location.pathname + window.location.search : currentPath;
        }
        setDestinationQuery(query ?? '');
        if (['/', '/works', '/todos', '/machines'].includes(normalized)) setDestinationRevision((n) => n + 1);
        const adminRoute = route.startsWith('/admin/');
        const withinTeam = route.startsWith('/admin/team/');
        const destinationOrg = incoming.get('org') ?? (adminRoute && admin && !platformAdmin ? center.orgId : orgId);
        const destinationTeam = withinTeam ? (incoming.get('team') ?? (teamAdmin ? dataTeamId : teamId)) : null;
        setTarget({ path: route, org: destinationOrg, team: destinationTeam });
        setScopeConflict(false);
        setSelectedExecutionId(incoming.get('execution') ?? incoming.get('exec'));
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

        setDrawerOpen(false);
        if (syncBrowserUrl && typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          for (const key of [
            'run',
            'work',
            'workKey',
            'execution',
            'exec',
            'trace',
            'node',
            'action',
            'profile',
            'welcome',
            'drift',
            'observation',
            'connector',
            'open',
            'todo',
            'template',
            'document',
            'capability',
            'repo',
            'q',
            'tab',
            'status',
            'filter',
            'release',
          ])
            params.delete(key);
          if (live || adminRoute || admin) {
            params.delete('org');
            if (!isWorkPage(currentPath) || !isWorkPage(normalized)) params.delete('team');
            if (adminRoute && destinationOrg !== orgId) params.set('org', destinationOrg);
            if (withinTeam && destinationTeam) params.set('team', destinationTeam);
          }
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
            if (status && !['queue', 'traces'].includes(status)) params.set('tab', status);
            params.delete('listTab');
          }
          incoming.forEach((value, key) => params.set(key, value));
          const querySuffix = params.toString() ? `?${params.toString()}` : '';
          window.history.replaceState(null, '', route + querySuffix);
        }
        if (normalized === '/admin/members' && incoming.get('action') === 'create')
          window.dispatchEvent(new Event('fasrun:create-team'));
        const profile = incoming.get('profile');
        if (
          profile === 'pat' ||
          profile === 'notifications' ||
          profile === 'roles' ||
          incoming.get('welcome') === orgId
        ) {
          setSettingsTab(profile ?? 'profile');
          shell.open('profile');
        }
        afterNavigation?.();
      });
    },
    [
      syncBrowserUrl,
      guard,
      progress,
      dismiss,
      currentPath,
      admin,
      teamAdmin,
      platformAdmin,
      center.orgId,
      orgId,
      teamId,
      dataTeamId,
      live,
    ],
  );

  const settingsReturn = useRef('/');
  const openSettings = (tab: string) => {
    if (currentPath !== '/settings') settingsReturn.current = center.route;
    setSettingsTab(tab);
    navigate('/settings');
  };
  const [scopeConflict, setScopeConflict] = useState(false);
  useEffect(() => {
    function changed() {
      if (admin) setScopeConflict(true);
      else toast({ id: 'scope-changed', message: scopeChangedMessage, tone: 'error' });
    }
    window.addEventListener('fasrun:scope-changed', changed);
    return () => window.removeEventListener('fasrun:scope-changed', changed);
  }, [admin, toast]);
  useEffect(() => {
    if (!live) return;
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('profile') ?? (params.get('welcome') === orgId ? 'profile' : null);
    if (tab === 'notifications' || tab === 'pat' || tab === 'roles' || tab === 'profile') {
      setSettingsTab(tab);
      shell.open('profile');
    }
  }, [live]);
  const profileWasOpen = useRef(false);
  useEffect(() => {
    if (profileWasOpen.current && panel !== 'profile' && syncBrowserUrl) {
      const url = new URL(window.location.href);
      url.searchParams.delete('profile');
      url.searchParams.delete('welcome');
      window.history.replaceState(null, '', url);
    }
    profileWasOpen.current = panel === 'profile';
  }, [panel, syncBrowserUrl]);
  const assistantDirty = useRef(false);
  const onAssistantDirty = useCallback((value: boolean) => {
    assistantDirty.current = value;
  }, []);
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

        until: number;
      };
      if (
        saved.until > Date.now() &&
        saved.sub === authSession.user.sub &&
        saved.orgId === authSession.orgId &&
        saved.teamId === authSession.teamId
      ) {
        const name = authSession.teamName ?? authSession.orgName + ' · 全部团队';
        notify('已切换至「' + name + '」', 'success');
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

      const destination = currentPath === '/works/detail' ? '/works' : center.route;
      try {
        const response = await fetch('/auth/scope', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(target),
        });
        await response.text();
        if (response.ok) {
          try {
            sessionStorage.setItem(
              'fasrun.switchedScope',
              JSON.stringify({ ...target, sub: authSession.user.sub, until: Date.now() + 60000 }),
            );
          } catch {
            /* Continue switching without a toast. */
          }
          window.location.replace(destination);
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
    [authSession, notify, msg, currentPath, center.route],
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
        setTarget({ path: center.route, org: nextOrgId, team: nextTeamId });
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
    [syncBrowserUrl, guard, dismiss, authSession, switchSession, center.route],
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
        navigate('/works/detail?' + new URLSearchParams({ work: workId, tab }).toString());
      },
      onOpenExecutionDetail: (executionId) => {
        setSelectedExecutionId(executionId);
        navigate('/executions/detail?execution=' + encodeURIComponent(executionId));
      },
      onOpenTraceForWork: (workId, traceId, teamId) => navigate(workTracePath(workId, traceId, teamId ?? dataTeamId)),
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
    [allDetailedWorks, navigate, orgId, persona.displayName, persona.memberId, dataTeamId],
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
  const destinationQueryRef = useRef(destinationQuery);
  destinationQueryRef.current = destinationQuery;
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
    session: adminSession,
    onHomeReady,
    path: currentPath,
    inbox,
    notify,
    navigate,
    onSummary: setSummary,
  });
  const effective = admin
    ? (bindings.data?.permissions ?? new Set(center.session?.permissions ?? persona.permissions))
    : persona.permissions;
  const app: AppShell = {
    theme,
    locale,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigate,
    notify,
  };
  const scopeModel: ScopeModel = {
    orgId,
    activeTeamId: teamId,
    permissions: effective,
    revision,
    invalidate(keys) {
      setRevision((current) => {
        const next = { ...current };
        for (const key of keys) next[key] = (current[key] ?? 0) + 1;
        return next;
      });
    },
  };
  const navPermissions = navigationPermissions(effective, center.roles, teamAdmin);
  if (
    (platformAdmin && (!center.roles.includes('platform_auditor') || center.roles.includes('platform_admin'))) ||
    (admin && !platformAdmin && center.roles.includes('platform_auditor'))
  )
    navPermissions.delete('audit.view');
  const allowEventRetry =
    center.roles.includes('org_admin') ||
    navPermissions.has('organization.manage') ||
    navPermissions.has('automation.manage');
  const allowSharedViews =
    center.roles.includes('org_admin') ||
    (teamAdmin && (navPermissions.has('automation.manage') || navPermissions.has('team.manage')));
  const adminRef = useRef(bindings);
  adminRef.current = bindings;
  const operationalRef = useRef(runtimeSource);
  operationalRef.current = runtimeSource;
  const pageSession = admin ? center.session : authSession;
  const dirtyRef = useRef(false);
  dirtyRef.current = shell.dirty;
  const [deferredScopes, setDeferredScopes] = useState<typeof updatedScopes>();
  useEffect(() => {
    if (!shell.dirty && deferredScopes) {
      setUpdatedScopes(deferredScopes);
      setDeferredScopes(undefined);
    }
  }, [shell.dirty, deferredScopes]);
  const refreshScopeData = useCallback(
    async (silent: boolean) => {
      if (!live || !pageSession) return;

      const request = () =>
        fetch('/auth/scopes/refresh', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-fasrun-surface': center.surface,
            'x-fasrun-expected-org-id': pageSession.orgId,
            ...(teamAdmin ? { 'x-fasrun-admin-team-id': pageSession.teamId ?? '' } : {}),
          },
          body: JSON.stringify({ orgId: pageSession.orgId, teamId: pageSession.teamId }),
        });
      let res = await request();
      if (silent && res.status === 409) res = await request();
      if (!res.ok) throw Error('已保存，工作空间信息更新失败，请刷新页面');
      const result = (await res.json()) as {
        scopes: PortalAuthSession['scopes'];
        reload: boolean;
      };
      if (!silent) broadcastScopes(pageSession.orgId);
      if (result.reload) {
        if (center.surface !== 'workbench') {
          setDeferredScopes(undefined);
          setUpdatedScopes({ session: authSession, scopes: result.scopes });
          setScopeConflict(true);
        } else if (!silent) window.location.reload();
        return;
      }
      if (silent && dirtyRef.current) {
        setDeferredScopes({ session: authSession, scopes: result.scopes });
        return;
      }
      setDeferredScopes(undefined);
      if (JSON.stringify(result.scopes) !== JSON.stringify(portalScopes))
        setUpdatedScopes({ session: authSession, scopes: result.scopes });
    },
    [live, pageSession, authSession, center.surface, teamAdmin, portalScopes],
  );
  useScopeSync(dataOrgId, live && !platformAdmin && !!pageSession, () => refreshScopeData(true));
  // Scope-only pages deliberately skip the wider admin data loader.
  const settingsOrgId = center.session?.apiBacked ? center.session.orgId : undefined;
  const settingsTeamId = center.session?.teamId ?? null;
  const scopeClients = useMemo(() => {
    if (!settingsOrgId) return { studio: undefined, settingsApi: portalApi };
    const scope = { orgId: settingsOrgId, teamId: settingsTeamId };
    return { studio: workflowStudioApi(scope), settingsApi: adminApi(scope) };
  }, [settingsOrgId, settingsTeamId]);
  const { studio, settingsApi } = scopeClients;
  const configApi = useMemo(
    () =>
      auditOnly && center.session
        ? adminApi({ ...center.session, teamId: null }, center.team?.teamId)
        : adminSession
          ? adminApi(adminSession)
          : portalApi,
    [adminSession, auditOnly, center.session, center.team],
  );
  const directoryOrgId = live ? pageSession?.orgId : undefined;
  const directoryTeamId = pageSession?.teamId ?? null;
  const directoryClient = useMemo(
    () => (directoryOrgId ? memberApi({ orgId: directoryOrgId, teamId: directoryTeamId }) : undefined),
    [directoryOrgId, directoryTeamId],
  );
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
      void configApi
        .reorder([...new Set(ids)])
        .then(() => operationalRef.current.refresh())
        .catch((err: Error) => notify(err.message, 'error'));
    };
    const stableOrchActions: OrchestrationActions = {
      onOpenWorkDetail: (id, tab) => orchActionsRef.current.onOpenWorkDetail(id, tab),
      onOpenExecutionDetail: (id) => orchActionsRef.current.onOpenExecutionDetail(id),
      onOpenTraceForWork: (...args) => orchActionsRef.current.onOpenTraceForWork(...args),
      onAnswerWaitingInput: (id, ans) => orchActionsRef.current.onAnswerWaitingInput(id, ans),
      onInterveneExecution: (id, act, note) => orchActionsRef.current.onInterveneExecution(id, act, note),
      onReleaseQueueItem: (id) => (live ? reorder(id, 'first') : orchActionsRef.current.onReleaseQueueItem(id)),
      onReorderQueueItem: (id, dir) => (live ? reorder(id, dir) : orchActionsRef.current.onReorderQueueItem?.(id, dir)),
      onDecideBudgetRelease: (id, dec) => {
        if (!pageSession) return orchActionsRef.current.onDecideBudgetRelease?.(id, dec);
        if (
          !orchStateRef.current.budgetReleases?.some(
            (r) => r.id === id && r.status === 'pending' && r.canDecide !== false,
          )
        )
          return;
        void configApi
          .decideBudgetRelease(id, dec)
          .then(async (result) => {
            const refreshed = await operationalRef.current.refresh();
            notify(
              !refreshed
                ? '审批已提交，请刷新查看最新状态'
                : dec === 'rejected'
                  ? '已拒绝超预算放行'
                  : result.dispatched
                    ? '已批准放行并派发执行'
                    : '已批准超预算放行',
              refreshed ? 'success' : 'error',
            );
          })
          .catch((err: Error) => notify(err.message, 'error'));
      },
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

    const directoryApi = directoryClient
      ? {
          ...directoryClient,
          refreshScopes: () => refreshScopeData(false),
        }
      : undefined;
    const identityPlugin = createIdentityWebPlugin({
      ...(center.surface === 'org-admin' && center.roles.includes('org_admin')
        ? {
            organizationInfo: {
              actorName: persona.displayName,
              actorEmail: pageSession?.user.email || persona.email,
              orgId: dataOrgId,
              orgName: dataOrgName,
              actorId: pageSession?.user.memberId ?? persona.memberId,
              markDirty,
              ...(directoryApi ? { api: directoryApi } : {}),
            },
          }
        : {}),
      ...(teamAdmin && center.roles.some((role) => role === 'org_admin' || role === 'team_lead')
        ? {
            teamInfo: {
              teamId: dataTeamId ?? '',
              teamName: dataTeamName,
              orgId: dataOrgId,
              markDirty,
              ...(directoryApi ? { api: directoryApi } : {}),
            },
          }
        : {}),
      teamLead: teamAdmin && center.roles.includes('team_lead'),
      ...(!pageSession
        ? {
            getAdminMembersProps: () => ({
              orgName,
              previewTeamId: teamAdmin ? dataTeamId : null,
              teamName: dataTeamName,
            }),
          }
        : {}),
      getAboutData: () => XINGHE_ABOUT_DATA,
      getSettingsMeta: () => settingsMetaRef.current,
      ...(pageSession
        ? {
            ...(live ? { getPlatformSettingsProps: () => ({ api: platformApi }) } : {}),
            getPlatformOrgsProps: () => (live ? organizationApi : { organizations: pageSession.organizations ?? [] }),
            ...(directoryApi
              ? {
                  getAdminMembersProps: () => {
                    const data = adminRef.current.data?.admin.directory;
                    return {
                      directoryFailed: adminRef.current.loadFailed || (!adminRef.current.loading && !data),
                      retryDirectory: adminRef.current.refresh,
                      orgName: pageSession.orgName,
                      liveDirectory: data
                        ? {
                            navigate,
                            managedTeamIds: center.teams.map((t) => t.teamId),
                            actorId: pageSession.user.memberId,
                            actorName: persona.displayName,
                            data,
                            orgId: pageSession.orgId,
                            refresh: adminRef.current.refresh,
                            ...directoryApi,
                          }
                        : null,
                    };
                  },
                }
              : {
                  getAdminMembersProps: () => ({
                    orgName: pageSession.orgName,
                    previewTeamId: pageSession.teamId,
                    teamName: pageSession.teamName ?? '',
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
        ? { sseStreamUrl: pageSession ? scopedStreamUrl(sseStreamUrl, pageSession) : sseStreamUrl }
        : {}),
      getCreateWorkRepos: () =>
        knowledgeStateRef.current.repoSettings.map((r) => ({
          repo: r.repo,
          defaultProcessKey: r.defaultProcessTemplateKey,
          defaultAutonomyLevel: r.autonomyLevel,
        })),
      onCreateWorkSubmit: (values) => createWorkSubmitRef.current(values),
      getOrgExecutionPolicyProps: () => ({ toast, markDirty, ...(pageSession ? { api: configApi } : {}) }),
      getExecutionPolicyProps: () => ({
        toast,
        markDirty,
        ...(pageSession
          ? {
              api: configApi,
              canViewTemplates: navigationPermissions(
                adminRef.current.data?.permissions ?? pageSession.permissions,
              ).has('env_template.view'),
            }
          : {}),
      }),
      getProactiveProps: () => ({
        ...adminRef.current.data?.admin.proactive,
        notify,
        organizationTimezone: displayScope?.timezone ?? 'Asia/Shanghai',
      }),
      getMergeRulesProps: () =>
        pageSession
          ? {
              readOnly: !adminRef.current.data?.permissions.has('merge.auto_rule'),
              onAuditNotice: (msg) => {
                adminRef.current.refresh();
                notify(msg, 'success');
              },
              initialRules: [],
              initialAssessments: [],
              ...adminRef.current.data?.admin.merge,
            }
          : {
              onAuditNotice: (msg) => notify(msg),
            },
    });

    const insightPlugin = createInsightWebPlugin({
      getState: () => ({
        ...insightStateRef.current,
        ...(pageSession ? { traces: operationalRef.current.snapshot?.lists.traces ?? [] } : {}),
      }),
      actions: {
        ...(pageSession
          ? {
              loadTrace: configApi.loadTrace,
              searchTraces: (filter, signal) => configApi.searchTraces(pageSession, filter, signal),
            }
          : {}),
        onOpenWorkDetail: (workId) => orchActionsRef.current.onOpenWorkDetail(workId, 'review'),
        onOpenExecutionDetail: (executionId) => orchActionsRef.current.onOpenExecutionDetail(executionId),
      },
      onOpenWork: (workId) => orchActionsRef.current.onOpenWorkDetail(workId, 'executions'),
      getPersonalAnalyticsProps: (ctx) => ({
        ...(!live && (rolePreset === 'org_admin' || rolePreset === 'team_lead')
          ? {
              usage: {
                initial:
                  new URLSearchParams(syncBrowserUrl ? window.location.search : destinationQueryRef.current).get(
                    'tab',
                  ) === 'attribution',
                teamId: ctx.teamId ?? null,
              },
            }
          : {}),
        orgName: orgNameRef.current,
        scopeMode: personalInsightScopeRef.current.scopeMode,
        allowedTeamIds: personalInsightScopeRef.current.allowedTeamIds,
        scopeLabel: personalInsightScopeRef.current.scopeLabel,
        attributionRows: XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
        feedbacks: workFeedbacksRef.current,
      }),
      getPersonalCostsProps: (ctx) => ({
        ...(!live &&
        ctx.hasPermission('budget.manage') &&
        ctx.hasPermission('cost.view') &&
        (ctx.teamId
          ? center.teams.some((t) => t.teamId === ctx.teamId)
          : center.orgs.some((o) => o.orgId === ctx.orgId))
          ? { onOpenBudgetConfig: () => ctx.navigate(ctx.teamId ? '/admin/team/budgets' : '/admin/budgets') }
          : {}),
        orgName: orgNameRef.current,
        scopeMode: personalInsightScopeRef.current.scopeMode,
        allowedTeamIds: personalInsightScopeRef.current.allowedTeamIds,
        scopeLabel: personalInsightScopeRef.current.scopeLabel,
        attributionRows: XINGHE_M5_ATTRIBUTION_DAILY_RECORDS,
      }),
      getPersonalActivityProps: () => ({
        canViewAudit: pageSession
          ? pageSession.scopes.adminScopes.some((o) => o.orgId === pageSession.orgId && managesOrg(o))
          : rolePreset !== 'platform_auditor',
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
        pageSession
          ? (operationalRef.current.snapshot?.lists.templates ?? []).map((t) => ({
              ...t,
              saveModels: async (config: NonNullable<EnvTemplateAdminItem['modelConfig']>) => {
                await configApi.saveTemplateModels(t.id, t.version, config);
                await operationalRef.current.refresh();
              },
            }))
          : envTemplatesRef.current,
      ...(!pageSession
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

    const team = teamAdmin ? center.team?.teamId : undefined;
    // Saved views fall back to the request scope when teamId is omitted.
    const canReadTeamViews = (id: string) =>
      center.roles.includes('org_admin') || workbenchTeams?.some((t) => t.teamId === id);
    const viewRequest =
      team && !canReadTeamViews(team) && center.session
        ? adminApi({ ...center.session, teamId: null }).operations
        : configApi.operations;
    const independent = [
      [
        'workflows',
        team ? '团队工作流中心' : '工作流中心',
        'automation.manage',
        studio && <WorkflowStudio onDirtyChange={markDirty} api={studio} teams={center.teams} teamId={team} />,
      ],
      [
        'variables',
        team ? '团队变量覆写' : '变量与密钥库',
        'variables.view',
        <VariableLibrary api={settingsApi} {...(team ? { team } : {})} />,
      ],
      [
        'ai-employees',
        team ? '团队 AI 助手知识绑定' : 'AI 专职助手',
        'personas.view',
        <AssistantPersonaSettings teams={center.teams} scope={team ?? 'organization'} api={settingsApi} />,
      ],
      ['config-migration', '配置迁移包', 'migration.view', <ConfigBundlePanel api={settingsApi} />],
      [
        'notifications',
        team ? '团队通知值班路由' : '通知路由与外发日志',
        'routing.view',
        directoryApi && (
          <>
            <NotificationRoutingPanel api={directoryApi} {...(team ? { team } : {})} />
            {!team &&
              (['email', 'feishu'] as const).map((channel) => (
                <section key={channel}>
                  <h3>{channel === 'email' ? '邮件' : '飞书'}</h3>
                  <DeliveryFailures api={directoryApi} channel={channel} />
                </section>
              ))}
          </>
        ),
      ],
    ] as const;
    const portalCorePlugin = createFrontendPlugin({
      id: 'fasrun.portal.core',
      displayName: 'Fasrun 帆驭门户内置扩展',
      version: '0.1.0',
      isBuiltIn: true,
      extensions: [
        ...independent.flatMap(([slug, title, permission, content]) => {
          const base = { surface: 'admin' as const, path: '/admin/' + slug, requiredPermissions: [permission] };
          return [
            createNavItemExtension({ ...base, id: 'portal.nav.' + slug, group: 'main', label: title, order: 58 }),
            createPageExtension({
              ...base,
              id: 'portal.page.' + slug,
              title,
              render: () => (
                <section
                  key={[center.orgId, team, slug].join('/')}
                  data-testid={'page-admin-' + slug}
                  className="org-settings fr-panel-stack"
                >
                  {(!live || (slug !== 'variables' && slug !== 'config-migration')) && <h2>{title}</h2>}
                  {live ? content : <p>请登录后管理此配置。</p>}
                </section>
              ),
            }),
          ];
        }),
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
          render: (ctx) => <UiSpecimenPage embedded initialTheme={ctx.theme} />,
        }),
      ],
    });

    const auditRequests =
      live && pageSession
        ? {
            verifyOrganizationAudit: configApi.verifyOrganizationAudit.bind(null, pageSession.orgId),
            queryOrganizationAudit: configApi.queryOrganizationAudit.bind(null, pageSession.orgId),
            downloadOrganizationAudit: configApi.downloadOrganizationAudit.bind(null, pageSession.orgId),
          }
        : {};
    const governancePlugin = createGovernanceWebPlugin({
      ...(pageSession
        ? {
            getAuditProps: () => ({
              notify,
              ...(live && !platformAdmin
                ? {
                    ...(team
                      ? { lockedTeam: team }
                      : {
                          eventRequest: configApi.operations,
                          canRetryEvents: allowEventRetry,
                        }),
                    renderViews: (selected, apply) => {
                      const target = team || selected;
                      const viewTeam = target && canReadTeamViews(target) ? target : undefined;
                      return (
                        <SafeFilterBar
                          target="audit"
                          teamId={viewTeam}
                          lockedTeam={!!team}
                          canShare={!!viewTeam && allowSharedViews}
                          request={viewRequest}
                          onApply={(ast) => apply(ast ? JSON.stringify(ast) : '')}
                        />
                      );
                    },
                  }
                : {}),
              ...auditRequests,
              orgId: pageSession.orgId,
              teams: pageSession.scopes.adminScopes.find((o) => o.orgId === pageSession.orgId)?.teams ?? [],
              onNavigate: navigate,
              canNavigate: (path) => {
                const grants = adminRef.current.data?.permissions;
                if (!grants) return false;
                if (path.startsWith('/works?'))
                  return (
                    authSession?.orgId === pageSession.orgId &&
                    grants.has('work.view') &&
                    (!path.includes('tab=traces') || grants.has('observe.view')) &&
                    pageSession.scopes.workbenchScopes.some((o) => o.orgId === pageSession.orgId)
                  );
                if (path === '/admin/plugins') return grants.has('plugin.view');
                if (path === '/admin/security-policies')
                  return grants.has('policy.propose') || grants.has('policy.confirm');
                return path === '/admin/budgets' && grants.has('cost.view');
              },
              orgName: pageSession.orgName,
              canViewPlatformChain: false,
            }),
            getBudgetsProps: () => ({
              ...adminRef.current.data?.admin.budgetContext,
              onCreatePolicy: async ({ monthlyLimitUsd, ...policy }) => {
                await configApi.saveBudget({
                  ...policy,
                  currency: 'USD',
                  monthlyLimit: monthlyLimitUsd,
                  hardThresholdPct: 100,
                });
                adminRef.current.refresh();
                notify('预算策略已创建', 'success');
              },
              team: !!pageSession.teamId,
              canManageBudgets: adminRef.current.data?.permissions.has('budget.manage') ?? false,
              onUpdatePolicy: async (id, changes) => {
                const policy = adminRef.current.data?.admin.budgets?.find((p) => p.id === id);
                if (!policy) throw new Error('预算策略已变更，请刷新重试。');
                const { scopeType, scopeRefId, parentPolicyId, currency, hardThresholdPct, downgradeModelProfile } =
                  policy;
                await configApi.saveBudget({
                  scopeType,
                  scopeRefId,
                  parentPolicyId,
                  currency,
                  hardThresholdPct,
                  downgradeModelProfile,
                  monthlyLimit: changes.monthlyLimitUsd,
                  mode: changes.mode,
                  warnThresholdPct: changes.warnThresholdPct,
                });
                adminRef.current.refresh();
                notify('预算策略已保存', 'success');
              },
              policies: adminRef.current.data?.admin.budgets ?? [],
            }),
            getSecurityPoliciesProps: () => ({
              orgId: pageSession.orgId,
              orgName: pageSession.orgName,
              policies: adminRef.current.data?.securityPolicies ?? [],
              proposals: adminRef.current.data?.securityProposals ?? [],
              team: teamAdmin,
              currentActorName: pageSession.user.name,
              canPropose: !teamAdmin && !!adminRef.current.data?.permissions.has('policy.propose'),
              teams: adminRef.current.data?.securityTeams ?? [],
              onProposePolicy: async (payload) => {
                await configApi.proposeSecurityPolicy(payload);
                adminRef.current.refresh();
                notify('已提交安全策略提议，等待另一位安全管理员在收件箱确认', 'success');
              },
              onProposeLevel: async (level) => {
                const baseline = adminRef.current.data?.baseline;
                if (!baseline) throw Error('未找到组织自主等级上限');
                await configApi.proposeLevel(baseline, level);
                adminRef.current.refresh();
                notify('已提交上限变更提案，等待另一位安全管理员在收件箱确认', 'success');
              },
            }),
          }
        : { getSecurityPoliciesProps: () => ({ team: teamAdmin }), getAuditProps: () => ({ notify }) }),
      getPluginsProps: () => ({ ...adminRef.current.data?.admin.plugins, live: !!pageSession, notify }),
    });
    const connectPlugin = createConnectWebPlugin(
      pageSession
        ? {
            getIntegrationsProps: () => ({
              ...(adminRef.current.integration ?? { integrations: [] }),
              webhookRequest: configApi.operations,
              webhookScope: pageSession.orgId,
            }),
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
    navigate,
    notify,
    toast,
    syncBrowserUrl,
    subscribeExecutionEvents,
    sseStreamUrl,
    exit,
    markDirty,
    getHomeRun,
    authSession,
    pageSession,
    refreshScopeData,
    studio,
    settingsApi,
    directoryClient,
    allowEventRetry,
    allowSharedViews,
    displayScope?.timezone,
    configApi,
    center,
    teamAdmin,
    dataOrgId,
    dataOrgName,
    dataTeamId,
    dataTeamName,
    orgName,
    rolePreset,
    changePreviewNotification,
  ]);

  const ctx: FrontendRuntimeContext = {
    orgId: dataOrgId,
    teamId: dataTeamId,
    memberId: pageSession?.user.memberId ?? persona.memberId,
    memberDisplayName: persona.displayName,
    effectivePermissions: effective,
    hasTeamRole: !!dataTeamId,
    theme,
    currentPath,
    hasPermission: (permission) => effective.has(permission),
    navigate,
  };

  const assistantClient = useMemo(
    () => (live ? createAssistantClient(authSession, 'workbench', true) : undefined),
    [live, authSession],
  );
  const adminNavItems = !center.valid
    ? []
    : platformAdmin
      ? registry.getVisiblePlatformNavItems(navPermissions)
      : registry
          .getVisibleNavItems('admin', navPermissions)
          .filter(
            (item) =>
              (!auditOnly || item.path === '/admin/audit') &&
              (item.path !== '/admin/proactive-governance' || center.roles.includes('org_admin')) &&
              (teamAdmin ? teamPages : orgPages).includes(item.path.slice(7)),
          );
  const visibleNavItems = registry
    .getVisibleNavItems('workbench', navigationPermissions(persona.permissions))
    .filter((item) => !live || livePaths.includes(item.path));
  const translatedGroups = (items: typeof adminNavItems, team = false) =>
    groupShellNav(items, team).map((section) => ({
      ...section,
      group: msg(section.group),
      links: section.links.map((link) => ({ ...link, label: msg(link.label), sidebarLabel: msg(link.sidebarLabel) })),
    }));
  const groups = translatedGroups(visibleNavItems);
  const configGroups = translatedGroups(adminNavItems, teamAdmin);
  const canViewBackup = platformAdmin && center.valid && !scopeConflict && effective.has('platform.backup_view');
  const liveBackup = usePlatformBackup(live && canViewBackup ? pageSession?.user.memberId : undefined);
  const bannerReport = live ? liveBackup.report : backupReport;
  const showBackupAlertStrip =
    canViewBackup && bannerReport && (bannerReport.alertLevel === 'critical' || !bannerReport.status.walArchiveHealthy);
  const showCreateWork = registry.canShowCreateWorkAction(persona.permissions);
  const resolution = registry.resolvePage(currentPath, navPermissions);

  const unreadNotificationCount = live
    ? inbox.unread
    : scopedState.notifications.filter((n) => !n.readAt && !n.archivedAt).length;

  const counts =
    live && summary?.orgId === orgId && summary.memberId === persona.memberId && summary.teamId === teamId
      ? summary
      : undefined;
  const bannerScope = JSON.stringify([orgId, persona.memberId, teamId]);
  const adminDataReady: Partial<Record<string, boolean>> = {
    '/admin/env-templates': !!lists?.templates,
  };
  const missingRuntime = tenantAdmin && adminDataReady[currentPath] === false;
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
    notificationNavigation,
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
  const showAgent = !standalone;
  const agentActive = showAgent && currentPath === '/agent';
  useEffect(() => {
    if (agentActive && panel === 'assistant') navigate('/', () => setPanel('assistant'));
  }, [agentActive, panel, navigate]);
  const currentGroup = (admin ? configGroups : groups).find((group) =>
    group.links.some((link) => link.item.path === currentPath),
  );
  const currentLink = currentGroup?.links.find((link) => link.item.path === currentPath);
  const currentPageTitle = agentActive
    ? 'AI工作台'
    : ((toolbar === 'insights' ? currentLink?.sidebarLabel : currentLink?.label) ??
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
        document.querySelector('[role=dialog],[role=listbox]') ||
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
  const visibleNodes = standalone ? [] : scopedState.nodes;
  const total = live ? (counts?.totalNodes ?? 0) : visibleNodes.length;
  const machineCount = live && !counts ? '—' : onlineNodeCount + '/' + total;
  const health = offline
    ? 'offline'
    : (healthStatus ?? (!onlineNodeCount ? 'offline' : onlineNodeCount * 2 < total ? 'degraded' : 'healthy'));
  const latency = health === 'offline' ? '—' : '18 ms';
  const healthText = { healthy: msg('正常'), offline: msg('离线'), degraded: msg('降级'), pending: ' —' };
  const healthLabel = msg('执行节点') + healthText[health];
  const canSeeBudget =
    !standalone && persona.permissions.has('cost.view') && persona.permissions.has('insight.usage_view');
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
  const menuOpen = accountOpen || panel === 'quota';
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
  const switcherScopes = teamAdmin
    ? {
        ...portalScopes,
        workbenchScopes: portalScopes.adminScopes.flatMap((org) => {
          const teams = managedTeams(org);
          return teams.length ? [{ ...org, teams, allTeamsOption: false }] : [];
        }),
      }
    : portalScopes;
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
    ...(!standalone && persona.permissions.has('member.manage')
      ? { onCreateTeam: () => navigate('/admin/members?tab=teams&action=create') }
      : {}),
    scopes: switcherScopes,
    surface: 'workbench' as const,
    currentOrgId: teamAdmin ? center.orgId : orgId,
    currentTeamId: teamAdmin ? dataTeamId : teamId,
    onSelectScope: handleSelectScope,
  };
  const scopes = switcherScopes.workbenchScopes;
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
        section: msg('工作台导航'),
        hint: group,
        icon: <Icon size={16} strokeWidth={1.75} />,
        run: () => navigate(item.path),
      })),
    ),
    ...(!admin && !standalone
      ? scopedState.works.slice(0, 5).map((work) => ({
          label: work.key + ' · ' + work.title,
          section: msg('近期工作项'),
          hint: msg('工作'),
          icon: <ShellIcon name="inbox" />,
          run: () => orchestrationActions.onOpenWorkDetail(work.id),
        }))
      : []),
    ...(standalone
      ? []
      : scopes.flatMap((org) =>
          org.teams.map((t) => ({
            label: msg('切换团队：') + t.name,
            hint: org.name,
            icon: <ShellIcon name="home" />,
            run: () => handleSelectScope(org.orgId, t.teamId),
          })),
        )),
    ...center.entries.map(({ kind, title, href }) => ({
      label: title,
      section: '配置中心',
      icon: <Settings size={16} />,
      run: () => {
        if (kind === 'organization') window.open(href, '_blank', 'noopener,noreferrer');
        else navigate(href);
      },
    })),
    {
      label: msg('打开 AI 助手'),
      hint: '⌘J',
      icon: <ShellIcon name="sparkle" />,
      run: () => shell.open('assistant'),
    },
    ...visibleNavItems
      .filter((item) => !groups.some((g) => g.links.some((l) => l.item === item)))
      .map((item) => ({ label: item.label, section: msg('其他页面'), run: () => navigate(item.path) })),
  ];
  const quick = [
    [
      live ? '完整新建工作' : msg('新建执行工作'),
      msg('投递至当前团队执行队列'),
      '/works/new',
      <Plus key="plus" size={16} />,
    ],
    [msg('从规格模板创建'), msg('复用团队标准规格与验收清单'), '/specs', <ShellIcon key="spec" name="fileText" />],
    [msg('发起代码评审 (PR)'), msg('触发 AI 预审与端到端验证'), '/repos', <ShellIcon key="pr" name="gitBranch" />],
    [msg('接入执行节点'), msg('绑定个人开发机或团队 Runner'), '/machines', <ShellIcon key="runner" name="server" />],
  ] as const;
  const inspect = () => {
    setPopup('');
    toast({ id: 'check', tone: 'loading', message: msg('正在自检') + msg('执行节点') });
    progress('check', 1200, () =>
      toast({
        id: 'check',
        tone: health === 'healthy' ? 'success' : health === 'offline' ? 'error' : 'warning',
        message: msg('自检完成 · ') + healthLabel,
      }),
    );
  };
  const assistantLabel = msg('AI 助手 ⌘J');
  const helpLabel = msg('帮助中心');
  function showTip(event: React.MouseEvent | React.FocusEvent) {
    if (!(event.target instanceof Element)) return;
    const anchor = event.target.closest<HTMLElement>('[data-shell-tip]');
    const text = anchor?.dataset.shellTip;
    if (!anchor || !text || anchor.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) return;
    const side = !!anchor.closest('.sidebar');
    if (side && !mini && anchor.hasAttribute('data-tip-on-overflow')) {
      const label = anchor.querySelector('.nav-item-label, .fr-footer-label');
      if (label && label.scrollWidth <= label.clientWidth) return;
    }
    setTip({ text, anchor, placement: side ? 'right' : 'bottom' });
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
  const allowed = adminNavItems.some((item) => item.path === currentPath);
  const livePlatformPage =
    live &&
    platformAdmin &&
    !['/admin/platform/orgs', '/admin/platform/settings', '/admin/platform/audit'].includes(currentPath);
  const latest = deferredScopes && deferredScopes.session === authSession ? deferredScopes.scopes : portalScopes;
  const watermarkOrg =
    (admin ? latest.adminScopes : latest.workbenchScopes).find((o) => o.orgId === dataOrgId) ??
    (admin ? latest.workbenchScopes : latest.adminScopes).find((o) => o.orgId === dataOrgId);
  const [personalZone, setPersonalZone] = useState<string>();
  const timed = !!(watermarkOrg?.watermarkEnabled && watermarkOrg.watermark?.timestamp);
  useEffect(() => {
    setPersonalZone(undefined);
    if (!timed || !pageSession || !live) return;
    const controller = new AbortController();
    const refresh = () => {
      void memberApi(pageSession)
        .read?.<{ preferences: { timezone: string; timezoneSource: string } }>('me/preferences', controller.signal)
        .then(({ preferences }) => {
          if (!controller.signal.aborted)
            setPersonalZone(preferences.timezoneSource === 'personal' ? preferences.timezone : undefined);
        })
        .catch(() => undefined);
    };
    refresh();
    window.addEventListener('fasrun:mail-preference', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('fasrun:mail-preference', refresh);
    };
  }, [timed, pageSession, live]);
  const configContent = admin ? (
    <ConfigCenterLayout
      center={center}
      groups={configGroups}
      path={currentPath}
      orgName={dataOrgName}
      member={persona.memberId}
      name={persona.displayName}
      toggleTheme={toggleTheme}
      dark={theme === 'dark'}
      logout={exit}
      navigate={navigate}
      switchScope={navigate}
    >
      {healthStatus === 'offline' && (
        <div className="fr-banner" data-tone="offline">
          {msg('集群离线')}
        </div>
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
          {bannerReport.alerts.join(' · ') || msg('备份状态异常，请及时检查 WAL 归档与全量备份。')}
        </SystemBanner>
      )}
      {center.chooseTeam || center.operatorDirectory ? (
        <section className="config-team-picker">
          <h2>{center.chooseTeam ? '请选择可管理团队' : '组织与团队管理'}</h2>
          {center.teams.map((t) => (
            <Button
              key={t.teamId}
              onClick={() => {
                if (center.operatorDirectory)
                  navigate('/admin/team/execution-policy?team=' + encodeURIComponent(t.teamId));
                else handleSelectScope(center.orgId, t.teamId);
              }}
            >
              {t.name}
            </Button>
          ))}
          {!center.teams.length && <p>暂无可管理团队</p>}
        </section>
      ) : scopeConflict ? (
        <section role="alert" data-testid="config-scope-conflict">
          <p>配置范围与当前会话不一致，请刷新页面重新确认权限。</p>
          <Button onClick={() => window.location.reload()}>刷新页面</Button>
        </section>
      ) : !center.valid || !allowed || resolution.status !== 'ok' ? (
        <section role="alert" data-testid="page-forbidden">
          {msg('无权限访问')}
        </section>
      ) : livePlatformPage ? (
        <LivePlatformPage
          path={currentPath}
          canManageBackups={effective.has('platform.upgrade')}
          backup={liveBackup}
          onBackupUpdated={liveBackup.update}
        />
      ) : tenantAdmin &&
        (bindings.loading ||
          (missingRuntime && !runtimeSource.snapshot && !runtimeSource.failed && effective.has('work.view'))) ? (
        <PageSkeleton path={currentPath} />
      ) : tenantAdmin && (bindings.loadFailed || missingRuntime) ? (
        <section role="alert">
          <p>{msg('当前页面暂不可用')}</p>
          <Button
            onClick={() => {
              bindings.refresh();
              void runtimeSource.refresh();
            }}
          >
            重试
          </Button>
        </section>
      ) : (
        resolution.page.render(ctx)
      )}
    </ConfigCenterLayout>
  ) : null;
  if (standalone) {
    return (
      <WorkbenchProviders
        app={app}
        scope={scopeModel}
        searchOnly={!!watermarkOrg?.memberSecurity?.searchOnly}
        theme={theme}
      >
        {configContent}
        {dialog && (
          <ConfirmDialog
            title={dialog.title}
            confirmLabel={dialog.confirmLabel}
            onClose={() => setDialog(null)}
            onConfirm={() => {
              setDialog(null);
              dialog.run();
            }}
          >
            <p>{dialog.message}</p>
          </ConfirmDialog>
        )}
        {live && expiring && (
          <SessionWarning
            saved={false}
            close={() => {
              dismissSessionWarning();
              setExpiring(false);
            }}
            login={loginWithDraft}
          />
        )}
        <ToastStack
          items={shell.toasts}
          onDismiss={(id) => shell.setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </WorkbenchProviders>
    );
  }
  const inboxLink = groups.flatMap((g) => g.links).find((l) => l.item.path === '/todos');
  const renderLink = ({ item, sidebarLabel: label, Icon, order }: (typeof groups)[number]['links'][number]) => {
    const badge = live ? badges[item.path] : item.badgeCount?.(ctx);
    const showBadge = badge !== undefined && (badge > 0 || Object.hasOwn(badges, item.path));
    const navLabel = showBadge ? label + ' (' + badge + ')' : label;
    const active =
      currentPath === item.path ||
      (item.path === '/works' && ['/works/detail', '/executions/detail', '/works/new'].includes(currentPath));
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
          <Badge
            count={badge}
            max={99}
            color={item.path === '/admin/plugins' && badge > 0 ? 'red' : 'gray'}
            selected={active}
            className={item.path === '/admin/plugins' && badge > 0 ? 'nav-badge fr-alert-count' : 'nav-badge'}
            testId={'nav-badge-' + item.id}
          />
        )}
      </button>
    );
  };
  const mark = watermarkOrg?.watermark ?? defaultWatermark;
  const sidebar = (
    <aside className="sidebar" data-testid={isMobile ? 'mobile-nav-drawer' : 'desktop-sidebar'}>
      {!isMobile && (
        <div className="sidebar-edge-wrap">
          <button
            type="button"
            className="sidebar-edge-btn"
            data-testid="sidebar-toggle"
            data-shell-tip={(mini ? msg('展开侧栏') : msg('收起侧栏')) + ' ⌘\\'}
            aria-label={mini ? msg('展开侧栏') : msg('收起侧栏')}
            aria-expanded={!mini}
            onClick={() => {
              setCollapsed(!mini);
              setTip(null);
            }}
          >
            {mini ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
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
        {inboxLink && renderLink(inboxLink)}
      </div>
      {groups.length > 0 && <hr className="sidebar-shortcuts-divider" />}
      <div
        className="sidebar-nav"
        role="navigation"
        aria-label={msg('个人工作台') + msg('导航')}
        onScroll={() => setTip(null)}
      >
        {groups.map(({ group, testId, links }) => (
          <div key={group} data-testid={testId} className="nav-group">
            {links
              .slice()
              .sort((a, b) => visibleNavItems.indexOf(a.item) - visibleNavItems.indexOf(b.item))
              .filter((link) => link !== inboxLink)
              .map(renderLink)}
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
        <ConfigEntry
          entries={center.entries}
          navigate={navigate}
          mini={mini}
          open={popup === 'config'}
          preview={() => {
            setTip(null);
            setPopup('config');
          }}
          toggle={() => shell.toggle('config')}
          close={closeFooterMenu}
        />
        <div className="sidebar-profile">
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
                workspace.scopes.workbenchScopes.length > 0 && (
                  <ScopeSwitcher
                    {...workspace}
                    variant="account"
                    expanded={popup === 'workspace'}
                    onExpandedChange={(open) => setPopup(open ? 'workspace' : 'user')}
                  />
                )
              }
              organization={orgName}
              memberId={persona.memberId}
              memberDisplayName={persona.displayName}
              memberEmail={persona.email}
              roleSummary={msg(accountRole ? ROLE_LABELS_ZH[accountRole] : '未分配角色')}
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
              onShortcuts={() => {
                closeFooterMenu();
                setShortcuts(true);
              }}
              {...(!standalone && (!authSession || quotaRow)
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
          {!standalone && (
            <button
              type="button"
              className={'tool-icon-btn sidebar-notifications' + (notificationsActive ? ' active' : '')}
              aria-current={notificationsActive ? 'page' : undefined}
              data-testid="sidebar-notifications-btn"
              aria-label={notificationsLabel}
              aria-expanded={notificationsActive ? undefined : panel === 'notifications'}
              data-shell-tip={notificationsLabel}
              onClick={openNotifications}
            >
              <Bell size={16} />
              {unreadNotificationCount > 0 && (
                <Badge className="notif-badge" count={unreadNotificationCount} testId="sidebar-unread-badge" />
              )}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
  return (
    <WorkbenchProviders
      app={app}
      scope={scopeModel}
      searchOnly={!!watermarkOrg?.memberSecurity?.searchOnly}
      theme={theme}
    >
      {!platformAdmin && watermarkOrg?.watermarkEnabled && (
        <ScreenWatermark
          mark={mark}
          name={persona.displayName}
          email={pageSession?.user.email || persona.email || persona.memberId}
          timezone={personalZone ?? watermarkOrg.timezone ?? 'Asia/Shanghai'}
          dark={theme === 'dark'}
        />
      )}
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
        surface="workbench"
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
          if (!(err instanceof LoginRedirect) && !(err instanceof ScopeChanged)) notify(message, 'error');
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
          className={'fr-shell' + (mini ? ' sidebar-collapsed' : '')}
          data-fasrun-focus=""
          data-testid="fasrun-portal-shell"
          data-guiding={intro === 'guide' || undefined}
          data-guide-create={(currentPath === '/' && guide.target === '/works/new') || undefined}
          data-mobile={String(isMobile)}
          data-theme={theme}
          data-surface="workbench"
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
                data-shell-tip={`${msg('Fasrun 帆驭')} ${FASRUN_EDITION} ` + msg('个人工作台')}
                data-testid="brand-home-btn"
                type="button"
                onClick={() => navigate('/')}
              >
                <ScopeLogo
                  orgId={orgId}
                  version={center.purePlatform ? null : activeOrgScope?.logoVersion}
                  fallback={<FasrunBrandMark />}
                />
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
                ref={toolbar === 'library' ? setToolbarTarget : undefined}
              >
                <strong>{currentGroup ? currentGroup.group : msg(toolbarGroups[toolbar])}</strong>
                {toolbar === 'works' && live ? (
                  <nav className="work-sections" aria-label={msg('工作')} ref={setWorkTabsTarget}>
                    <span className="works-toolbar-current">{msg('工作管理')}</span>
                  </nav>
                ) : section ? (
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
                    {orgName + ' / ' + teamName}
                  </span>
                  <span className="breadcrumb-slash">/</span>
                  <strong className="breadcrumb-current">{currentPageTitle}</strong>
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
                    <span className="search-trigger-text">{msg('搜索工作、规格、执行或输入命令...')}</span>
                    <kbd className="kbd-cap">⌘K</kbd>
                  </button>
                </div>
                <div ref={topbarActions} className="topbar-actions">
                  {!live && (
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
                            {healthLabel} {!live && msg('· 本地巡检')}
                          </strong>
                          {visibleNodes.map((n, index) => (
                            <span key={n.id}>
                              {n.hostname} ·{' '}
                              {n.status === 'offline' || health === 'offline'
                                ? msg('离线')
                                : (n.status === 'busy' ? msg('忙碌') : msg('在线')) + ' · ' + (18 + index * 3) + ' ms'}
                            </span>
                          ))}
                          <button type="button" data-testid="health-check" onClick={inspect}>
                            {msg('一键自检')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {showCreateWork && (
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
                        aria-label={msg('发起工作')}
                        data-testid="topbar-create-work"
                        onClick={handleCreateWork}
                      >
                        <Plus size={15} />
                        <span>{msg('发起工作')}</span>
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
          {!isMobile
            ? sidebar
            : drawerOpen && (
                <SlideOverDrawer
                  title={msg('导航')}
                  size="navigation"
                  layout="panel"
                  closeLabel={msg('关闭导航')}
                  onClose={closeFooterMenu}
                >
                  {sidebar}
                </SlideOverDrawer>
              )}
          {tip && !commandPaletteOpen && !dialog && !shortcuts && !panel && (
            <Tooltip
              anchorElement={tip.anchor}
              title={tip.text}
              placement={tip.placement}
              open
              enterable={false}
              onOpenChange={() => setTip(null)}
            />
          )}
          <div className="fr-body">
            <TopProgressBar active={shell.busy} />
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
            {!admin && persona.permissions.has('work.view') && (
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
              {guideEnabled && currentPath === '/' && <GuideBar guide={guide} />}
              {configContent ??
                (pure && resolution.status === 'ok' ? (
                  <>
                    <section className="fr-blueprint" data-testid="shell-content-slot">
                      <strong>
                        {msg('内容插槽 ·')} {teamName} / {currentPageTitle}
                      </strong>
                      <p>{msg('当前框架处于「无内容」纯净模式，可直接体验顶栏与侧栏的全局交互。')}</p>
                      <button type="button" onClick={() => setPure(false)}>
                        {msg('返回业务页面')}
                      </button>
                    </section>
                  </>
                ) : (
                  <KnowledgeRouteProvider key={section} section={section} documentId={documentId}>
                    <PageToolbar.Provider
                      value={
                        toolbar === 'library' && toolbarTarget && !scopePending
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
                        ) : live && currentPath === '/search' && resolution.status === 'ok' && !standalone ? (
                          <SearchResultsPage
                            key={[orgId, teamId, searchQuery].join('/')}
                            state={scopedState}
                            actions={actions}
                            initialQuery={searchQuery}
                            onBack={() => navigate(searchReturn.current)}
                            onNavigate={navigate}
                          />
                        ) : live && currentPath === '/about' ? (
                          <LiveAbout key={orgId} home={() => navigate('/')} />
                        ) : live && !standalone && livePaths.includes(currentPath) ? (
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
                            destinationRevision={destinationRevision}
                            renderWorkTabs={
                              toolbar === 'works' && workTabsTarget && !scopePending
                                ? (discovering, select, extra) =>
                                    createPortal(
                                      <>
                                        <button
                                          type="button"
                                          data-testid="work-section-list"
                                          className={
                                            !discovering && !extra?.active ? 'works-toolbar-current' : undefined
                                          }
                                          aria-current={!discovering && !extra?.active ? 'page' : undefined}
                                          onClick={() => select(false)}
                                        >
                                          {msg('工作管理')}
                                        </button>
                                        <button
                                          type="button"
                                          data-testid="work-filter-proactive"
                                          className={discovering ? 'works-toolbar-current' : undefined}
                                          aria-current={discovering ? 'page' : undefined}
                                          onClick={() => select(true)}
                                        >
                                          {msg('主动发现')}
                                        </button>
                                        {extra &&
                                          ['queue', ...(extra.canTrace ? ['traces'] : [])].map((tab) => (
                                            <button
                                              type="button"
                                              key={tab}
                                              className={extra.active === tab ? 'works-toolbar-current' : undefined}
                                              aria-current={extra.active === tab ? 'page' : undefined}
                                              onClick={() => extra.open(tab)}
                                            >
                                              {tab === 'queue' ? (
                                                <>
                                                  排队与调度 {extra.count !== undefined && <small>{extra.count}</small>}
                                                </>
                                              ) : (
                                                '执行链路'
                                              )}
                                            </button>
                                          ))}
                                      </>,
                                      workTabsTarget,
                                    )
                                : undefined
                            }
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
                        ) : live && !admin && currentPath !== '/settings' && currentPath !== '/specimen' ? (
                          <section>
                            <h1>{msg('当前页面暂不可用')}</h1>
                            <button type="button" onClick={() => navigate('/')}>
                              {msg('前往仪表盘')}
                            </button>
                          </section>
                        ) : resolution.status === 'ok' ? (
                          resolution.page.render(ctx)
                        ) : resolution.status === 'forbidden' ? (
                          <section role="alert" data-testid="page-forbidden">
                            <h1>{msg('无权限访问')}</h1>
                            <p>
                              {msg('当前角色缺少访问「')}
                              {resolution.page.title}
                              {msg('」所需的权限。')}
                            </p>
                          </section>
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
                  </KnowledgeRouteProvider>
                ))}
            </main>
          </div>
          {panel === 'profile' && (
            <ProfileCenter
              {...profileProps}
              key={JSON.stringify([orgId, persona.memberId, settingsTab])}
              close={dismiss}
              {...(!live ? { switchView: openSettings } : {})}
            />
          )}
          {panel === 'quota' && !standalone && (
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
          {panel === 'notifications' && !standalone && (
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
              hasWorkbench={!standalone && (!live || !!authSession?.permissions.includes('work.view'))}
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
            <Dialog
              title={msg('快捷键一览')}
              onClose={() => setShortcuts(false)}
              footer={
                <Button size="sm" variant="primary" onClick={() => setShortcuts(false)}>
                  {msg('知道了')}
                </Button>
              }
            >
              <dl className="fr-shortcut-list">
                {[
                  { label: '全局命令面板', key: 'K', modifier: true },
                  { label: '展开或收起侧栏', key: '\\', modifier: true },
                  { label: '打开 AI 助手', key: 'J', modifier: true },
                  ...(canQuickCreate
                    ? [
                        { label: '快捷发起工作', key: 'C', modifier: false },
                        { label: '在快捷弹窗中提交', key: 'Enter', modifier: true },
                      ]
                    : []),
                  { label: '快捷键一览', key: '?', modifier: false },
                  { label: '关闭当前浮层', key: 'Esc', modifier: false },
                ].map(({ label, key, modifier }) => (
                  <div key={key}>
                    <dt>{msg(label)}</dt>
                    <dd>
                      {modifier && (
                        <>
                          <kbd>⌘</kbd>
                          <span>/</span>
                          <kbd>Ctrl</kbd>
                          <span>+</span>
                        </>
                      )}
                      <kbd>{key}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </Dialog>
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
            state={scopedState}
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
    </WorkbenchProviders>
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
  return (
    <Dialog
      title={title}
      icon={<Clock size={20} aria-hidden="true" />}
      closeLabel={dismiss}
      descriptionId="session-warning-body"
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {defer}
          </Button>
          <Button variant="primary" onClick={login}>
            {relogin}
          </Button>
        </>
      }
      className="fr-session-warning"
    >
      <div id="session-warning-body">{body}</div>{' '}
    </Dialog>
  );
}
