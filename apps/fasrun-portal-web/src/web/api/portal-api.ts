import type { TaskRow } from '../TaskTray.js';
import type { BundleSnapshot } from '@fasrun/plugin-governance-web';
import type { PermissionRule } from '@fasrun/plugin-identity-web';
import type { WorkflowStudioApi, StudioRun, StudioDefinition, CatalogStep } from '@fasrun/plugin-workflow-react';
import type { WorkflowTrigger } from '@fasrun/plugin-workflow-common';
import type { CustomAssistantEmployee, AssistantShortcutTask } from '@fasrun/plugin-entry-common';
import type { ExperimentAttemptDetail } from '@fasrun/plugin-orchestration-web';
import type {
  AutopilotWorkSummary,
  VerificationPreviewRequest,
  VerificationPreviewResult,
} from '@fasrun/plugin-workflow-common';
import type { RuntimeVariableView, RuntimeVariableInput } from '@fasrun/plugin-connect-web';
import type { ConfigBundleDiff } from '@fasrun/plugin-governance-web';
import type { CardRequest } from '@fasrun/frontend-app';
import type { DeclarativeCard } from '@fasrun/frontend-plugin-api';
import { permissionTeams } from '../../config-scope.js';
import type {
  TeamExecutionPolicyResponse,
  TeamExecutionPolicy,
  OrganizationExecutionPolicyResponse,
  OrganizationExecutionPolicy,
} from '@fasrun/plugin-orchestration-web';
import type { PluginReviewRequestRecord } from '@fasrun/plugin-governance-web';
import type { GovernanceProposal } from '@fasrun/plugin-entry-web';
import type {
  ProactiveObservationRecord,
  ConvertProactiveObservationPayload,
  IgnoreProactiveObservationPayload,
  ConvertProactiveObservationResult,
} from '@fasrun/plugin-orchestration-web';
import type {
  AuditChainVerificationSummary,
  AuditSummary,
  AuditPageFilters,
  GovernanceAuditEventView,
} from '@fasrun/plugin-governance-web';
import { PLATFORM_ORG_ID } from '@fasrun/contracts-core';
import type { Surface } from '../../config-scope.js';
import { insightDates, type PlatformTelemetryPageProps } from '@fasrun/plugin-insight-web';
import type { NotificationCounts } from '@fasrun/plugin-entry-common';
import type {
  AboutFasrunResponse,
  MemberOptions,
  MemberPreference,
  PlatformSettingsDocument,
  PlatformReleaseRecord,
  PlatformIncompatibleNode,
  CreatePlatformReleasePayload,
  UpdatePlatformBackupStatusPayload,
  PlatformBackupHealthReport,
} from '@fasrun/plugin-identity-common';
import type { TicketReference, DateRange } from '@fasrun/ui';
import type { TraceDetailResponse } from '@fasrun/plugin-insight-web';
import type {
  MemberConnectionsResponse,
  CreatePatPayload,
  IssuedPersonalAccessToken,
} from '@fasrun/plugin-identity-common';
import { currentUserName, personName } from '../member-display.js';
import type {
  CreateWorkFormValues,
  CreateWorkPageProps,
  InspectorContext,
  GateProgress,
} from '@fasrun/plugin-orchestration-web';
import {
  machineInScope,
  type MachineList,
  type MachineRun,
  type MemberMachinesPageProps,
} from '@fasrun/plugin-environment-web';
import type { CatalogSource } from '@fasrun/plugin-spec-web';
import type { SecurityPolicyView } from '@fasrun/plugin-governance-web';
import { adminData, adminLists, searchTraces, type Runtime } from './admin.js';
import type {
  PersonalActivityPageProps,
  AdminUsageInsightsPageProps,
  PersonalAnalyticsPageProps,
  PersonalCostsPageProps,
} from '@fasrun/plugin-insight-web';
import type { CodeMapQueryResult, KnowledgeWebStateSnapshot, RepositoryProvider } from '@fasrun/plugin-knowledge-web';
import type {
  ConnectorDetails,
  ConnectorMetrics,
  ConnectorSettings,
  ExternalSourceTeamBinding,
  MappingPreviewInput,
  MappingPreviewResult,
  ConnectorMappings,
  RotationInput,
  IntegrationProvider,
  ExternalIntegrationView,
  McpClientView,
} from '@fasrun/plugin-connect-web';
import { TODO_CHANNELS, type TodoResolutionChannel } from '@fasrun/plugin-entry-common';
import type {
  NotificationItem,
  TodoItem,
  AssistantConversationRecord,
  OrganizationPersonas,
  TeamPersonas,
  AssistantPersonaId,
  AssistantContextRef,
  AssistantUntrustedContext,
  AssistantMessageRecord,
  AssistantPendingActionCard,
  AssistantOverrides,
  AssistantSurface,
  ConfirmAssistantActionResult,
  SendAssistantMessageResult,
} from '@fasrun/plugin-entry-common';
import { ScopeChanged, unauthorized } from './login.js';
import type { PortalAuthSession } from '../../auth.js';

import type { MemberPermissionsResponse, MemberProfileResponse } from '@fasrun/plugin-identity-common';

export const livePaths = [
  '/about',
  '/',
  '/works',
  '/works/detail',
  '/works/new',
  '/repos',
  '/specs',
  '/knowledge',
  '/todos',
  '/notifications',
  '/machines',
  '/insights/analytics',
  '/insights/costs',
  '/insights/activity',
];
export interface WorkbenchSummary {
  escalatedTodos?: number;
  attention?: Pick<NonNullable<WorkbenchSummary['overview']>, 'failed24h' | 'backlog' | 'incompatibleNodes'>;
  overview?: {
    invitationProgress?: boolean;
    failed24h: number;
    completedThisWeek?: number;
    tokens?: number;
    backlog?: {
      pending: number;
      limit: number;
      highestTeam?: { teamId: string; teamName: string; pending: number; limit: number };
    };
    personalSubscriptionCalls?: number;
    incompatibleNodes?: number;
    repoStats?: Record<string, { currentSpecs: number; openDrifts: number }>;
    knowledge: { id: string; title: string; updatedAt: string }[];
    runs: {
      id: string;
      workId: string;
      workKey?: string;
      executionCode?: string;
      nodeCode?: string | null;
      executor?: string | null;
      modelLabel?: string | null;
      callMode?: 'personal_subscription' | 'team_api' | null;
      repo?: string | null;
      durationMs: number;
      startedAt: string | null;
    }[];
  };
  orgId: string;
  memberId: string;
  teamId: string | null;
  activeWorks: number;
  pendingTodos: number;
  openDrifts: number;
  currentSpecs: number;
  repositories: number;
  onlineNodes: number;
  totalNodes: number;
}
export class TodoConflict extends Error {
  constructor(
    readonly resolvedByName: string | null,
    readonly resolvedChannel: TodoResolutionChannel | null,
  ) {
    super('该待办已由其他渠道处理，正在刷新。');
  }
}
type TodoPage = {
  items: TodoItem[];
  teamPendingCapacity?: { pendingCount: number; maxPendingDecisions: number; pausedByLimit: boolean };
};
export class WorkEditConflict extends Error {}
export class WorkArchived extends WorkEditConflict {}
export interface WorkSessionSnapshot {
  session: AssistantConversationRecord;
  participants: { memberId: string; name?: string; role: string; lastReadMessageId?: string }[];
  activeTodos: TodoItem[];
  messages: AssistantMessageRecord[];
  lastEventSeq: number;
}
export interface InboxLink {
  id: string;
  workId?: string;
  teamId?: string;
  sessionId: string | null;
  source: string;
  urgency: string;
  title: string;
  kind: string;
}
export type WorkContext = InspectorContext;
export interface Work extends TicketReference {
  autopilotSummary?: AutopilotWorkSummary;
  reviewPrs?: WorkContext['reviewPrs'];
  version?: number;
  description?: string;
  nodeCode?: string | null;
  workKey?: string;
  latestExecutionCode?: string | null;
  executionCodes?: string[];
  executionIds?: string[];
  createdAt?: string;
  latestTraceId?: string | null;
  latestExecutionId?: string | null;
  latestRun?: { id?: string; executionCode?: string; status: string; attemptNumber: number };
  launch?: { specLevel?: string; reference?: { id: string; kind: string }; branch?: string };
  configurationStage?: 'open' | 'drafted' | 'locked';
  automaticWorkflow?: boolean;
  processTemplateId?: string | null;
  workType?: CreateWorkFormValues['workType'];
  maxReplans?: number;
  callMode?: 'team_api' | 'personal_subscription';
  costCents?: number;
  triggerMemberName?: string;
  dispatchPriority?: number;
  progress?: GateProgress & {
    releaseCheck?: { highRisk: boolean; blocked: boolean; changedFiles?: number; failed: boolean };
    mergedPr?: { prNumber: number; mergedAt: string | null; mergeMethod: string | null } | null;
    paused?: boolean;
    retryable?: boolean;
    workKey?: string;
    referenceKind?: string | null;
    specLevel?: string | null;
    endMode?: string | null;
    activeKey?: string | null;
    total: number;
    completed: number;
    failed: number;
    checks: number;
    passedChecks: number;
    failedChecks: number;
  };
  teamId?: string | null;
  triggerMemberId: string;
  updatedAt: string;
  id: string;
  title: string;
  repo: string;
  status: string;
  phase: string;
  source: string;
  authorizationRecordId: string;
  externalUrl: string | null;
}
export interface Repository {
  id: string;
  repo: string;
  teamId: string;
  defaultProcessTemplateId: string | null;
  defaultEnvTemplateId: string | null;
  updatedAt: string;
  autoMergeOnExternalApproval?: boolean;
  autonomyLevel: KnowledgeWebStateSnapshot['orgMaxAutonomyLevel'];
}
interface Template {
  id: string;
  name: string;
  description?: string;
  bodyMarkdown?: string;
}
type RepoRow = KnowledgeWebStateSnapshot['repoSettings'][number];
interface Options {
  activity?: Record<string, { count: number; items: NonNullable<RepoRow['activeWorksSample']> }>;
  connectors?: Record<string, NonNullable<RepoRow['connector']>>;
  orgMaxAutonomyLevel?: KnowledgeWebStateSnapshot['orgMaxAutonomyLevel'];
  items: Repository[];
  environments: Template[];
  integrations: Record<string, string>;
  providers?: Record<string, RepositoryProvider>;
}
interface Cache {
  repo: string;
  branch: string;
  commitSha: string;
  rawContent: string;
  syncedAt: string;
  prReviewUrl: string | null;
  parsedSummary: { constraintsSummary?: unknown };
}
interface Integration extends Partial<ConnectorDetails> {
  readonly connectorCode?: string;
  keyFingerprint?: string | null;
  lastSyncedAt?: string | null;
  lastSyncSummary?: string | null;
  id: string;
  provider: ExternalIntegrationView['provider'];
  name: string;
  healthStatus: ExternalIntegrationView['healthStatus'];
  scope: string[];
  disabledAt: string | null;
}

const observationsUrl = '/api/orchestration/v1/proactive/observations';
async function loadObservations(
  request: ReturnType<typeof scopedRequest>,
  session: PortalAuthSession,
  signal: AbortSignal,
) {
  const team = session.teamId ? '?teamId=' + encodeURIComponent(session.teamId) : '';
  const { items } = await request<{ items: ProactiveObservationRecord[] }>(observationsUrl + team, signal);
  return items.filter((o) => o.orgId === session.orgId && (!session.teamId || o.teamId === session.teamId));
}
const experiments = '/api/workflow/v1/experiments';
const experimentPath = (id: string) => experiments + '/' + encodeURIComponent(id);
const works = '/api/orchestration/v1/works',
  knowledge = '/api/knowledge/v1/',
  entry = '/api/entry/v1/',
  integrations = '/api/connect/v1/integrations',
  me = '/api/identity/v1/me/';
// The view is fixed for the lifetime of this browser document. Never re-read scope from the shared cookie.
let expectedScope: Record<string, string> = { 'x-fasrun-surface': 'workbench' };
export function bindPortalScope(session: Pick<PortalAuthSession, 'orgId' | 'teamId'>, surface: Surface = 'workbench') {
  expectedScope = scopeHeaders(session, surface);
}
function scopeHeaders(session: Pick<PortalAuthSession, 'orgId' | 'teamId'>, surface: Surface) {
  const teamId = surface === 'team-admin' || surface === 'workbench' ? session.teamId : null;
  return {
    'x-fasrun-surface': surface,
    'x-fasrun-expected-org-id': session.orgId,
    'x-fasrun-expected-team-id': teamId ?? '',
    ...(surface === 'team-admin' ? { 'x-fasrun-admin-team-id': teamId ?? '' } : {}),
  };
}
export function scopedStreamUrl(path: string, session: Pick<PortalAuthSession, 'orgId' | 'teamId'>) {
  const url = new URL(path, window.location.href);
  if (url.origin !== window.location.origin) return path;
  url.searchParams.set('_expectedOrg', session.orgId);
  url.searchParams.set('_expectedTeam', session.teamId ?? '');
  return url.href;
}
export const scopeChangedMessage = '工作空间已在其他标签页切换，请刷新当前页';
// Capture admin headers on the client, not in the shared workbench transport.
// A late write keeps its original scope even after SPA navigation.
function scopedRequest(headers: Record<string, string>) {
  return <T>(
    url: string,
    signal?: AbortSignal,
    body?: object,
    key?: string,
    method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ) => request<T>(url, signal, body, key, method, headers);
}
const platformRequest = scopedRequest(scopeHeaders({ orgId: PLATFORM_ORG_ID, teamId: null }, 'platform-admin'));
function configRequest(session: Pick<PortalAuthSession, 'orgId' | 'teamId'>) {
  return scopedRequest(scopeHeaders(session, session.teamId ? 'team-admin' : 'org-admin'));
}
async function request<T>(
  url: string,
  signal?: AbortSignal,
  body?: object,
  key?: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST',
  headers = expectedScope,
): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'error',
    ...(signal ? { signal } : {}),
    headers,
    ...(method === 'DELETE' ? { method } : {}),
    ...(body
      ? {
          method,
          headers: { ...headers, 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
          body: JSON.stringify(body),
        }
      : {}),
  }).catch((error: unknown) => {
    if (!signal?.aborted) window.dispatchEvent(new Event('fasrun:check-service'));
    throw error;
  });
  if ([502, 503, 504].includes(response.status)) window.dispatchEvent(new Event('fasrun:check-service'));
  const text = await response.text();
  if (!response.ok) {
    if (response.status === 404 && url.startsWith(experiments + '/by-work/')) return null as T;
    if (response.status === 422 && url === works && text.includes('workflow.preview_required'))
      throw Object.assign(new Error('请先完成有效试跑预览并锁定至少一个冻结评测文件。'), {
        code: 'workflow.preview_required',
      });
    if (response.status === 409 && text.includes('portal.scope_changed')) {
      if (!signal?.aborted) window.dispatchEvent(new Event('fasrun:scope-changed'));
      throw new ScopeChanged(scopeChangedMessage);
    }
    if (response.status === 401 && !signal?.aborted) unauthorized();
    if (url.startsWith('/api/entry/v1/assistant/employees')) {
      if (response.status === 409) throw Error('员工标识已存在或记录已变更，请刷新后重试。');
      if (response.status === 422 && text.includes('entry.invalid_skill_policy'))
        throw Error('技能策略无效，请检查写操作权限及团队可用工具。');
      throw Error('员工配置请求失败，请检查权限及填写内容。');
    }
    if (url.startsWith('/api/workflow/v1/') && !url.startsWith(experiments))
      throw Error(
        response.status === 403
          ? '没有目标团队的工作流管理权限。'
          : response.status === 503
            ? '工作流服务不可用，请检查服务及密钥配置。'
            : '请求失败，请检查工作流配置、版本及运行状态。',
      );
    if (url.startsWith('/api/connect/v1/webhook-') || url.startsWith('/api/governance/v1/domain-events/'))
      throw Object.assign(Error('投递操作失败'), { status: response.status });
    if (url.endsWith('/execution-policy') && [403, 422].includes(response.status)) {
      if (response.status === 403) throw Error('当前账号无权查看或修改此执行策略');
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
      if (
        body &&
        typeof body === 'object' &&
        'message' in body &&
        typeof body.message === 'string' &&
        /[\u4e00-\u9fff]/.test(body.message)
      )
        throw Error(body.message);
      throw Error('执行策略参数无效，请检查并发上限、标签与升级时间');
    }
    if (url === '/api/identity/v1/teams' && body && (response.status === 402 || response.status === 403))
      throw Object.assign(Error('当前账号未获创建团队授权'), { status: response.status });
    if (url.startsWith('/api/identity/v1/') && response.headers.get('content-type')?.includes('json')) {
      let problem: { detail?: string; message?: string; code?: string; memberId?: string } = {};
      try {
        const parsed: unknown = JSON.parse(text);
        if (parsed && typeof parsed === 'object') problem = parsed;
      } catch {
        /* proxies may return plain text */
      }
      if (problem.code === 'identity.member_deactivated')
        throw Object.assign(Error('成员已离职，请由组织管理员重新激活'), { memberId: problem.memberId });
      if (
        response.status === 409 &&
        /^\/api\/identity\/v1\/teams\/[^/?]+(?:\?|$)/.test(url) &&
        problem.detail?.includes('团队信息已被')
      )
        throw Object.assign(Error(problem.detail), { status: 409 });
      if (response.status === 409 && /\/organization(?:\/(?:sms|mail-service))?(?:\?|$)/.test(url))
        throw Object.assign(Error('组织配置已被其他管理员更新，请刷新后重试'), { status: 409 });
      const detail = problem.detail ?? problem.message;
      if (typeof detail === 'string' && detail) throw Error(detail);
      if (response.status === 403) throw Error('当前身份无权管理这个团队或角色');
      if ([409, 422].includes(response.status)) throw Error('请检查输入和当前状态');
    }
    // Connector forms display only localized errors selected by status and a known API code.
    if (body && url.startsWith(integrations + '/') && !url.endsWith('/sync-issues')) {
      let code: unknown;
      try {
        code = (JSON.parse(text) as { code?: unknown }).code;
      } catch {
        // An older Core or an upstream proxy may return an empty or non-JSON response.
      }
      throw Object.assign(Error('连接器请求失败'), {
        status: response.status,
        code: typeof code === 'string' ? code : undefined,
      });
    }
    if (
      response.status === 409 &&
      (url.startsWith(pluginsUrl + '/requests/') ||
        url.startsWith(policyUrl + '/proposals/') ||
        url.startsWith(knowledge + 'change-proposals/'))
    )
      throw Object.assign(Error('提议状态已变更，请刷新收件箱。'), { status: 409 });
    if (response.status === 409 && url.startsWith(works + '/') && url.endsWith('/steer'))
      throw Object.assign(Error('执行状态冲突'), { status: 409 });
    if (response.status === 409 && url.startsWith('/api/environment/v1/machines/'))
      throw Object.assign(Error('节点配置或执行状态已变更，请刷新后重试。'), { status: 409 });
    if (response.status === 409 && url.startsWith(works + '/') && url.endsWith('/details')) {
      if (
        response.headers.get('content-type')?.includes('json') &&
        (JSON.parse(text) as { code?: string }).code === 'orchestration.work_archived'
      )
        throw new WorkArchived('已结束的工作已封存，不可编辑。');
      throw new WorkEditConflict('工作已更新。当前草稿已保留，请重新打开编辑窗口核对最新内容。');
    }
    if (
      response.status === 409 &&
      (url.endsWith('/resolve') || url.endsWith('/confirm')) &&
      response.headers.get('content-type')?.includes('json')
    ) {
      const problem = JSON.parse(text) as { code?: string; resolvedByName?: unknown; resolvedChannel?: string };
      if (problem.code === 'entry.todo_already_resolved')
        throw new TodoConflict(
          typeof problem.resolvedByName === 'string' ? (personName(problem.resolvedByName) ?? null) : null,
          TODO_CHANNELS.find((channel) => channel === problem.resolvedChannel) ?? null,
        );
    }
    if (url === policyUrl + '/proposals' && response.status === 409)
      throw Error('此策略已有待确认的提议，请前往收件箱查看。');
    if (url.endsWith('/merge-rules') && response.status === 422) {
      const detail = response.headers.get('content-type')?.includes('json')
        ? (JSON.parse(text) as { detail?: string; message?: string })
        : {};
      const message = detail.detail ?? detail.message ?? text;
      throw Error(
        /[一-龥]/.test(message)
          ? message
          : text.includes('observation')
            ? '观察记录尚未达到自动放行门槛，请先使用观察模式。'
            : text.includes('threshold')
              ? '低风险自动放行阈值不得超过组织上限。'
              : text.includes('org_disabled')
                ? '组织已禁用自动合并。'
                : '合并规则不符合组织限制，请检查阈值和路径。',
      );
    }
    if (response.status === 403) throw Object.assign(Error('当前账号无此操作权限。'), { status: 403 });
    const problem = response.headers.get('content-type')?.includes('json')
      ? (JSON.parse(text) as { detail?: string; code?: string; problemCode?: string })
      : undefined;
    if (
      response.status === 409 &&
      url.startsWith(specRoot) &&
      (problem?.code === 'spec.trace_unavailable' || problem?.problemCode === 'spec.trace_unavailable')
    )
      throw Object.assign(Error('尚未采集完整测试追溯，请重新同步仓库后再核对。'), {
        status: 409,
        code: 'spec.trace_unavailable',
      });
    const detail = problem?.detail;
    if (
      response.status === 404 &&
      url.startsWith(knowledge + 'code-map?') &&
      text.includes('knowledge.code_map_not_found')
    )
      return null as T;
    throw Object.assign(Error(detail || '请求失败，请检查接入配置后重试。'), { status: response.status });
  }
  return (text ? JSON.parse(text) : undefined) as T;
}
function sameScope(session: PortalAuthSession, summary: WorkbenchSummary) {
  return (
    summary.orgId === session.orgId && summary.memberId === session.user.memberId && summary.teamId === session.teamId
  );
}
function validateSummary(session: PortalAuthSession, summary: WorkbenchSummary | undefined) {
  if (summary && !sameScope(session, summary)) throw Error('组织范围已更改，请刷新页面。');
}

// Retain only alert counts, never the overview's runs, usage or knowledge across pages.
const attentionBySession = new WeakMap<
  PortalAuthSession,
  {
    scope: string;
    expires: number;
    attention: WorkbenchSummary['attention'];
  }
>();

async function loadWorkbenchSummary(
  session: PortalAuthSession,
  signal: AbortSignal,
  home = false,
  get: ReturnType<typeof scopedRequest> = request,
) {
  const scope = JSON.stringify([session.orgId, session.user.memberId, session.teamId]);
  const cached = attentionBySession.get(session);
  const fresh = cached?.scope === scope && cached.expires > Date.now();
  const query = home || !fresh ? '?overview=1&weekStart=' + weekStart(new Date()).getTime() : '';
  const result = await get<WorkbenchSummary>(entry + 'workbench-summary' + query, signal);
  if (!result || !sameScope(session, result)) return result;
  if (result.overview && !signal.aborted) {
    const { failed24h, backlog, incompatibleNodes } = result.overview;
    const attention = {
      failed24h,
      ...(backlog ? { backlog } : {}),
      ...(incompatibleNodes !== undefined ? { incompatibleNodes } : {}),
    };
    attentionBySession.set(session, { scope, expires: Date.now() + 60_000, attention });
    return { ...result, attention };
  }
  return fresh && cached.attention ? { ...result, attention: cached.attention } : result;
}

function repositoryFields(settings: Options | undefined, caches: Cache[], teamId: string | null) {
  const repos = (settings?.items ?? []).filter((r) => !teamId || r.teamId === teamId);
  const visible = new Set(repos.map((r) => r.repo));
  function scoped<T>(map: Record<string, T> = {}) {
    return Object.fromEntries(Object.entries(map).filter(([repo]) => visible.has(repo)));
  }
  return {
    repos,
    orgMaxAutonomyLevel: settings?.orgMaxAutonomyLevel,
    envs: settings?.environments ?? [],
    repositoryActivity: scoped(settings?.activity),
    connectors: scoped(settings?.connectors),
    bindings: scoped(settings?.integrations),
    providers: scoped(settings?.providers),
    caches: caches.filter((f) => visible.has(f.repo)),
  };
}

function insightQuery(page: string, offset: number | DateRange = 0) {
  const [fromDate, toDate] = typeof offset === 'number' ? insightDates(page, offset) : offset;
  return '/api/insight/v1/me/' + page + '?' + new URLSearchParams({ fromDate, toDate, details: '1' }).toString();
}
function weekStart(today: Date) {
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  return monday;
}
function weeklyQuery() {
  const today = new Date();
  const monday = weekStart(today);
  const day = (date: Date) =>
    [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join(
      '-',
    );
  return '?fromDate=' + day(monday) + '&toDate=' + day(today);
}
const policyUrl = '/api/governance/v1/security-policies';
interface Policy extends Pick<
  SecurityPolicyView,
  'category' | 'scopeType' | 'status' | 'proposedBy' | 'confirmedBy' | 'confirmedAt' | 'version'
> {
  id: string;
  scopeLabel?: string;
  proposedByName?: string;
  confirmedByName?: string | null;
  scopeRefId: string;
  name: string;
  rulePayload: { maxAutonomyLevel?: 'L1' | 'L2' | 'L3'; excludedPaths?: string[] };
}
interface Proposal extends Omit<Policy, 'status'> {
  orgId?: string;
  proposedByName?: string;
  proposalCode?: string;
  decisionReason?: string | null;
  targetPolicyId: string | null;
  proposedBy: string;
  status: 'proposed' | 'confirmed' | 'rejected';
  createdAt: string;
}
type ChangeProposal = NonNullable<KnowledgeWebStateSnapshot['changeProposals']>[number] & { proposedByName?: string };
const pluginsUrl = '/api/governance/v1/plugins';
type DashboardLayout = readonly { id: string; wide: boolean }[];
const layoutUrl = (teamId: string) => entry + 'teams/' + encodeURIComponent(teamId) + '/dashboard-layout';
export function dashboardApi(session: PortalAuthSession) {
  const headers = { ...scopeHeaders(session, 'workbench'), 'x-fasrun-workbench-team': session.teamId ?? 'all' };
  const scoped = scopedRequest(headers);
  return {
    async save(this: void, layout: DashboardLayout) {
      if (!session.teamId) throw Error('请选择团队');
      await scoped(layoutUrl(session.teamId), undefined, { layout }, undefined, 'PUT');
    },
    bind(item: WorkbenchCard) {
      const id = item.installationId!;
      const key = item.id.slice(id.length + 1);
      const url = pluginsUrl + '/' + encodeURIComponent(id) + '/cards/' + encodeURIComponent(key);
      function gateway(ctx: CardRequest) {
        if (
          !/^[-\w.]+$/.test(key) ||
          key === '.' ||
          key === '..' ||
          ctx.orgId !== session.orgId ||
          (ctx.activeTeamId && ctx.activeTeamId !== session.teamId)
        )
          throw Error(scopeChangedMessage);
        return scopedRequest({ ...headers, 'x-fasrun-locale': ctx.locale, 'x-fasrun-time-zone': ctx.timeZone });
      }
      return {
        async read(endpoint: string, ctx: CardRequest, signal: AbortSignal) {
          const call = gateway(ctx);
          // Only this host-owned projection bypasses capability dispatch. Never fetch a supplied URL.
          if (endpoint === entry + 'workbench-summary') {
            const stats = await loadWorkbenchSummary(session, signal, false, call);
            if (!sameScope(session, stats)) throw Error(scopeChangedMessage);
            return [
              {
                type: 'metrics',
                items: [
                  { label: '活跃工作', value: stats.activeWorks },
                  { label: '待处理', value: stats.pendingTodos },
                  { label: '在线节点', value: stats.onlineNodes },
                ],
              },
            ];
          }
          return call(url, signal);
        },
        invoke: (actionId: string, ctx: CardRequest) => gateway(ctx)(url, undefined, { actionId }),
      };
    },
  };
}
export interface WorkbenchCard {
  installationId?: string;
  card?: DeclarativeCard;
  actionPermissions?: readonly string[];
  id: string;
  pluginName: string;
  title: string;
  summary: string;
  badgeText: string;
  highlightTone: string;
  quickLinks: { label: string; url: string }[];
  requireZeroHighRiskFindings: boolean;
  requireSpecFreshness: boolean;
  warnChangedFiles: number;
}
function pluginInbox(
  rows: PluginReviewRequestRecord[],
  permissions: ReadonlySet<string>,
  orgId: string,
): GovernanceProposal[] {
  return rows.flatMap((r) => {
    const review = r.status === 'pending_security_review';
    if (
      r.orgId !== orgId ||
      (!review && r.status !== 'security_reviewed') ||
      !permissions.has(review ? 'plugin.security_review' : 'plugin.approve')
    )
      return [];
    const d = r.permissionDiff;
    const mode = { in_process: '进程内受信任', container: '独立容器 gRPC', wasm_sandbox: 'WASM 沙箱' }[r.runtimeMode];
    const points = (r.manifest['permissionPoints'] ?? []) as { code: string; suggestedRoles?: string[] }[];
    return [
      {
        kind: 'plugin_review',
        id: r.id,
        code: r.reviewCode || r.pluginName,
        title:
          (typeof r.manifest['displayName'] === 'string' ? r.manifest['displayName'] : r.pluginName) +
          ' · ' +
          r.targetVersion,
        summary: [r.publisher, mode, r.source, r.artifactRef].join(' · '),
        scopeLabel: '组织',
        proposedBy: r.requestedByName || '未知成员',
        proposedById: r.requestedBy,
        createdAt: r.createdAt,
        targetPath: '/admin/plugins',
        plugin: {
          review,
          reviewerId: r.securityReviewedBy,
          reviewerName: r.securityReviewedByName || '安全管理员',
          reviewedAt: r.securityReviewedAt,
          notes: r.securityReviewNotes,
          domains: (r.manifest['permissions'] as { outboundDomains?: string[] })?.outboundDomains ?? [],
          changes: {
            新增平台服务: d.addedPlatformServices,
            新增出站域名: d.addedOutboundDomains,
            新增数据类别: d.addedDataCategories,
            新增权限点: d.addedPermissionPoints,
          },
          grants: points.flatMap((p) =>
            p.suggestedRoles?.length ? [{ permissionCode: p.code, roles: p.suggestedRoles }] : [],
          ),
        },
      },
    ];
  });
}
function proposalInbox(
  session: PortalAuthSession,
  member: string,
  security: Proposal[],
  changes: ChangeProposal[],
): GovernanceProposal[] {
  const org = session.scopes.workbenchScopes.find((o) => o.orgId === session.orgId);
  const author = (id: string, name?: string) =>
    !id
      ? (personName(name) ?? '组织成员')
      : id === session.user.memberId
        ? member
        : (personName(name) ?? (id.startsWith('mem_') ? '组织成员' : id.startsWith('system:') ? '系统' : id));
  const fields: Record<string, string> = {
    maxAutonomyLevel: '自主级别上限',
    excludedPaths: '排除路径',
    excludedRepos: '排除仓库',
    excludedEntityIds: '排除对象',
    allowedProviders: '允许的提供商',
    deniedProviders: '禁用的提供商',
    allowedModels: '允许的模型',
    deniedTools: '禁用的工具',
    deniedGroups: '禁用的工具组',
    allowedHosts: '允许的主机',
    deniedHosts: '禁用的主机',
    name: '名称',
    gateTimeoutHours: '审批超时（小时）',
    maxReplans: '最大重新规划次数',
    applicableWorkTypes: '适用工作类型',
    frontPhaseDefinition: '规划阶段定义',
    fasfilePatch: '仓库配置变更',
  };
  const describeChanges = (payload: object) =>
    Object.entries(payload)
      .map(
        ([key, value]) =>
          (fields[key] ?? key) +
          ' · ' +
          (Array.isArray(value) ? value.join('、') || '无' : typeof value === 'string' ? value : JSON.stringify(value)),
      )
      .join('\n');
  const rows: GovernanceProposal[] = [];
  for (const p of security) {
    if (
      p.status !== 'proposed' ||
      (p.orgId && p.orgId !== session.orgId) ||
      (p.scopeType === 'organization' && p.scopeRefId !== session.orgId)
    )
      continue;
    rows.push({
      kind: 'security_policy',
      id: p.id,
      code: p.proposalCode || '安全策略提议',
      title: p.name,
      summary: describeChanges(p.rulePayload ?? {}) || p.name,
      scopeLabel:
        p.scopeType === 'organization'
          ? session.orgName
          : p.scopeType === 'team'
            ? (p.scopeLabel ?? org?.teams.find((t) => t.teamId === p.scopeRefId)?.name ?? '团队')
            : '项目 · ' + (p.scopeLabel ?? p.scopeRefId),
      proposedById: p.proposedBy,
      proposedBy: author(p.proposedBy, p.proposedByName),
      createdAt: p.createdAt,
      targetPath: '/admin/security-policies',
    });
  }
  for (const p of changes) {
    if (!['pending', 'proposed'].includes(p.status) || (p.orgId && p.orgId !== session.orgId)) continue;
    rows.push({
      kind: 'knowledge_change',
      id: p.id,
      code: p.proposalCode || '知识变更提议',
      title: p.title,
      summary: [p.rationale, describeChanges(p.proposedPayload ?? {})].filter(Boolean).join('\n'),
      scopeLabel: (p.targetKind === 'fasfile' ? '仓库 · ' : '流程模板 · ') + p.targetRef,
      proposedById: p.createdBy,
      proposedBy: author(p.createdBy, p.proposedByName),
      createdAt: p.createdAt,
      targetPath: '/knowledge',
    });
  }
  return rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}
interface BudgetUsage {
  warnTriggered?: boolean;
  hardLimitTriggered?: boolean;
  policy: { orgId: string; scopeType: string; scopeRefId: string; monthlyLimit: number; currency?: string };
  teamApiSpendUsd?: number;
  usagePct: number;
  teamApiCallCount: number;
  personalSubscriptionCallCount: number;
  personalSubscriptionTokens: number;
}
const specRoot = '/api/spec/v1/';
function catalogSource(request: ReturnType<typeof scopedRequest>): CatalogSource {
  return {
    archiveChange: (repo, changeDir) => request(specRoot + 'changes/archive', undefined, { repo, changeDir }),
    submit: (input) => request(specRoot + 'changes', undefined, input),
    summary: (signal) => request(specRoot + 'repos/summary', signal),
    async load(repo, signal) {
      const query = '?repo=' + encodeURIComponent(repo);
      type Detail = Awaited<ReturnType<CatalogSource['load']>>;
      const [catalog, result] = await Promise.all([
        request<Detail['catalog']>(specRoot + 'catalog' + query, signal),
        request<{ items: Detail['drifts'] }>(specRoot + 'drifts' + query, signal),
      ]);
      if (catalog.repo !== repo || result.items.some((row) => row.repo !== repo)) throw Error('仓库范围已改变');
      return { catalog, drifts: result.items };
    },
    search: (q, offset, signal, limit = 10) =>
      request(
        specRoot + 'search?' + new URLSearchParams({ q, offset: String(offset), limit: String(limit) }).toString(),
        signal,
      ),
    scan: (repo) => request(specRoot + 'drifts/scan', undefined, { repo }),
    archivedDesigns: (repo, capability, signal) =>
      request(
        specRoot +
          'archived-designs?' +
          new URLSearchParams({ repo, ...(capability ? { capability } : {}), limit: '200' }).toString(),
        signal,
      ),
    dismissDrift: (id, input) => request(specRoot + 'drifts/' + encodeURIComponent(id) + '/dismiss', undefined, input),
    reopenDrift: (id) => request(specRoot + 'drifts/' + encodeURIComponent(id) + '/reopen', undefined, {}),
    createDriftFixWork: (id, input) =>
      request(specRoot + 'drifts/' + encodeURIComponent(id) + '/create-work', undefined, { ...input, confirmed: true }),
  };
}
export const specSource = catalogSource(request);
async function loadActivity(days: number | DateRange, signal: AbortSignal, request: ReturnType<typeof scopedRequest>) {
  type Report = NonNullable<PersonalActivityPageProps['report']>;
  const url = insightQuery('activity', days) + '&limit=200';
  const first = await request<Report>(url, signal);
  if (first.items.length >= first.totalCount) return first;
  const items = new Map(first.items.map((item) => [item.id, item]));
  // Only the initial page needs the permission-filtered work details.
  const next = url.replace('&details=1', '');
  for (let offset = first.items.length; offset < first.totalCount;) {
    const page = await request<Report>(next + '&offset=' + offset, signal);
    if (
      page.orgId !== first.orgId ||
      page.scope.memberId !== first.scope.memberId ||
      page.scope.mode !== first.scope.mode ||
      JSON.stringify(page.scope.teamIds) !== JSON.stringify(first.scope.teamIds)
    )
      throw Error('活动范围已变更，请刷新页面。');
    if (!page.items.length) break;
    const before = items.size;
    for (const item of page.items) items.set(item.id, item);
    if (items.size === before) throw Error('活动列表已更新，请刷新页面。');
    offset += page.items.length;
  }
  return { ...first, items: [...items.values()] };
}

const githubOAuth = '/api/connect/v1/me/github-oauth';
export const profileApi = {
  oauthStatus: (signal: AbortSignal) =>
    request<{ enabled: boolean; authorized: boolean; expired: boolean; externalUsername: string | null }>(
      githubOAuth + '/status',
      signal,
    ),
  authorizeGithub: async () => {
    const { url } = await request<{ url: string }>(githubOAuth + '/start', undefined, {});
    if (!url.startsWith('https://github.com/login/oauth/authorize?')) throw Error('授权地址无效');
    window.location.assign(url);
  },
  revokeGithub: () => request<void>(githubOAuth, undefined, undefined, undefined, 'DELETE'),
  channels: async (signal: AbortSignal) =>
    (
      await request<{ availableChannels?: { workbench: true; email: boolean; feishu: boolean } }>(
        entry + 'notification-preferences',
        signal,
      )
    ).availableChannels,
  preferences: async () => (await request<{ preferences: MemberPreference }>(me + 'preferences')).preferences,
  savePreferences: (value: MemberOptions & { timezone?: string | null }) =>
    request(me + 'preferences', undefined, value, undefined, 'PUT'),

  connections: (signal?: AbortSignal) => request<MemberConnectionsResponse>(me + 'connections', signal),
  issue: (payload: CreatePatPayload) => request<IssuedPersonalAccessToken>(me + 'tokens', undefined, payload),
  revoke: (kind: 'tokens' | 'clients', id: string) =>
    request<void>(me + kind + '/' + encodeURIComponent(id), undefined, undefined, undefined, 'DELETE'),
  notify: (eventType: string, channels: string[]) =>
    request<void>(entry + 'notification-preferences', undefined, { eventType, channels }, undefined, 'PUT'),
  github: (action: 'unlink' | 'issues' | 'verify', data: object) =>
    request<void>(me + 'github/' + action, undefined, data),
  start: () =>
    request<{ code: string; id: string; interval: number; mode?: 'connector' }>(me + 'github/start', undefined, {}),
  verify: (id: string, signal: AbortSignal) =>
    request<{ linked?: boolean; interval?: number }>(me + 'github/verify', signal, { id }),
};
import type { WorkbenchStateSnapshot as SearchState } from '@fasrun/plugin-entry-web';
type SearchItem = SearchState['searchCorpus'][number];
function destination(item: SearchItem) {
  const id = item.entityId;
  switch (item.entityType) {
    case 'execution':
      return '/works/detail?' + new URLSearchParams({ work: item.workId ?? '', tab: 'executions', run: id }).toString();
    case 'work':
      return '/works/detail?work=' + encodeURIComponent(id);
    case 'node':
      return '/machines?node=' + encodeURIComponent(id);
    case 'todo':
      return '/todos?todo=' + encodeURIComponent(id);
    case 'connector':
      return '/admin/integrations?connector=' + encodeURIComponent(id);
    case 'drift':
      return '/specs?' + new URLSearchParams({ repo: item.repo ?? '', drift: id }).toString();
    case 'spec':
      return (
        '/specs?' +
        new URLSearchParams({ repo: item.repo ?? '', q: item.code, capability: item.capability ?? '' }).toString()
      );
    case 'repo':
      return '/repos?repo=' + encodeURIComponent(item.code);
    case 'template':
      return '/admin/env-templates?template=' + encodeURIComponent(id);
    case 'proposal':
      return '/admin/security-policies';
    case 'review':
      return '/admin/plugins';
    case 'observation':
      return '/works?' + new URLSearchParams({ tab: 'proactive', observation: id }).toString();
    default:
      return '/search';
  }
}
function effectivePermissions(session: PortalAuthSession, access: MemberPermissionsResponse) {
  if (access.orgId !== session.orgId || access.memberId !== session.user.memberId)
    throw Error('组织范围已更改，请刷新页面。');
  return new Set(access.effective.permissions.filter((p) => p.allowed).map((p) => p.permission));
}

// Multiple memberships grant navigation capabilities. A write still needs authorization for its target team.
async function workbenchPermissions(
  session: PortalAuthSession,
  access: MemberPermissionsResponse,
  request: ReturnType<typeof scopedRequest>,
  signal: AbortSignal,
  scopes = session.scopes,
) {
  const direct = effectivePermissions(session, access);
  if (session.teamId !== null) return direct;
  const org = scopes.workbenchScopes.find((o) => o.orgId === session.orgId && o.memberId === session.user.memberId);
  const grants = await Promise.all(
    permissionTeams(org).map(async ({ teamId }) =>
      effectivePermissions(
        session,
        await request<MemberPermissionsResponse>(me + 'permissions?teamId=' + encodeURIComponent(teamId), signal),
      ),
    ),
  );
  return new Set([...direct, ...grants.flatMap((p) => [...p])]);
}

function workRows(
  session: PortalAuthSession,
  member: string,
  workList: Work[],
  todos: TodoItem[],
  work?: Work,
  summary?: WorkbenchSummary,
) {
  // Only reuse persisted keys from this tenant response. List position is not the organization sequence.
  const workKeys = new Map<string, string>();
  function rememberKey(id: string, key?: string) {
    if (key && /^WRK-\d+$/.test(key)) workKeys.set(id, key);
  }
  for (const run of summary?.overview?.runs ?? []) rememberKey(run.workId, run.workKey);
  for (const todo of todos) rememberKey(todo.workId, todo.workKey);
  for (const item of work ? [...workList, work] : workList) {
    rememberKey(item.id, item.progress?.workKey);
    rememberKey(item.id, item.workKey);
  }
  const withName = (w: Work): Work => {
    const workKey = workKeys.get(w.id);
    return {
      ...w,
      ...(workKey ? { workKey } : {}),
      ...(w.triggerMemberId || w.triggerMemberName
        ? {
            triggerMemberName:
              w.triggerMemberId === session.user.memberId ? member : (personName(w.triggerMemberName) ?? '—'),
          }
        : {}),
    };
  };
  return {
    workList: workList.map(withName),
    work: work ? withName(work) : undefined,
    todos: todos.map((t) => ({
      ...t,
      resolvedByName: t.resolvedBy === session.user.memberId ? member : (personName(t.resolvedByName) ?? null),
    })),
  };
}

type WorkPage = {
  items: Work[];
  hasMore?: boolean;
  nextCursor?: string | null;
  activeWorks?: number;
  scopeVersion?: string;
};
import type { MemberApi } from '@fasrun/plugin-identity-web';
import type {
  PlatformOrganizationSummary,
  PlatformRole,
  ProvisionOrganizationPayload,
  ServiceAccountToken,
} from '@fasrun/plugin-identity-common';
const identityAdmin = '/api/identity/v1/';
export function memberApi(
  session: Pick<PortalAuthSession, 'orgId' | 'teamId'>,
): Pick<MemberApi, 'read' | 'write' | 'listTokens'> {
  const request = configRequest(session);
  const endpoint = (path: string) =>
    (path.startsWith('notification-outbox') ||
    path.startsWith('notification-routing/') ||
    path.startsWith('notification-templates')
      ? entry
      : identityAdmin) + path;
  return {
    read: <T>(path: string, signal: AbortSignal) => request<T>(endpoint(path), signal),
    listTokens: async (id) =>
      (await request<{ items: ServiceAccountToken[] }>(identityAdmin + 'service-accounts/' + id + '/tokens')).items,
    write: (path, body, method) => request(endpoint(path), undefined, body, undefined, method),
  };
}
const organizationsUrl = identityAdmin + 'platform/organizations';
type OrganizationResponse = {
  organization: PlatformOrganizationSummary;
  invitations?: { items: { acceptUrl?: string }[] };
};
export const organizationApi = {
  inviteMember: (body: { name: string; email: string; roleCode: PlatformRole }) =>
    platformRequest<{ acceptUrl?: string }>(identityAdmin + 'platform/members/invite', undefined, body),
  resendAdmin: (id: string) =>
    platformRequest<{ email: string; invitations: { items: { acceptUrl?: string }[] } }>(
      organizationsUrl + '/' + encodeURIComponent(id) + '/resend-admin-invite',
      undefined,
      {},
    ),
  readRoles: () =>
    platformRequest<{
      members: { id: string; name: string; email: string }[];
      items: { id: string; memberId: string; roleCode: PlatformRole }[];
      invitations: { id: string; email: string; roleCode: PlatformRole; status: string; expiresAt: string }[];
    }>(identityAdmin + 'platform/roles'),
  writeRole: (path: string, body: object) => platformRequest(identityAdmin + 'platform/roles/' + path, undefined, body),
  updateOrg: (id: string, body: object, restore: boolean) =>
    platformRequest<OrganizationResponse>(
      organizationsUrl + '/' + id + (restore ? '/reactivate' : ''),
      undefined,
      body,
      undefined,
      restore ? 'POST' : 'PATCH',
    ),
  onProvisionOrganization: (body: ProvisionOrganizationPayload) =>
    platformRequest<OrganizationResponse>(organizationsUrl, undefined, body),
  onDeactivateOrganization: (id: string) =>
    platformRequest<OrganizationResponse>(organizationsUrl + '/' + id + '/deactivate', undefined, {}),
  onArchiveOrganization: (id: string) =>
    platformRequest<OrganizationResponse>(organizationsUrl + '/' + id + '/archive', undefined, {}),
  loadOrganizations: async () =>
    (await platformRequest<{ items: PlatformOrganizationSummary[] }>(organizationsUrl)).items,
};
const platformSettings = '/api/identity/v1/platform/settings';
type SettingsResponse = { settings: PlatformSettingsDocument };
type TelemetryReport = NonNullable<PlatformTelemetryPageProps['reports']>[number];
type TelemetryConfig = NonNullable<PlatformTelemetryPageProps['initialConfig']>;
const telemetryUrl = '/api/insight/v1/platform/telemetry';
const publishersUrl = '/api/governance/v1/platform/trusted-publishers';
export const platformApi = {
  listPublishers: async () =>
    (
      await platformRequest<{
        items: { id: string; publisher: string; signingKeyRef: string; notes: string | null; createdAt: string }[];
      }>(publishersUrl)
    ).items,
  registerPublisher: (payload: { publisher: string; signingKeyRef: string; notes?: string }) =>
    platformRequest<unknown>(publishersUrl, undefined, payload),
  async configuration(path: string, signal: AbortSignal) {
    if (path === '/admin/platform/backups') {
      const report = await platformRequest<PlatformBackupHealthReport>(identityAdmin + 'platform/backups', signal);
      if (!report.status || !Array.isArray(report.alerts)) throw Error('缺少备份状态');
      return { kind: 'backups', report } as const;
    }
    if (path === '/admin/platform/telemetry') {
      const config = await platformRequest<TelemetryConfig>(telemetryUrl, signal);
      if (![0, 1, 2].includes(config.level)) throw Error('缺少遥测配置');
      return { kind: 'telemetry', config } as const;
    }
    const { items, incompatibleMachines } = await platformRequest<{
      items: PlatformReleaseRecord[];
      incompatibleMachines: PlatformIncompatibleNode[];
    }>(identityAdmin + 'platform/releases', signal);
    if (!Array.isArray(items) || !Array.isArray(incompatibleMachines)) throw Error('缺少版本或兼容性检测结果');
    return { kind: 'releases', items, incompatibleMachines } as const;
  },
  createRelease: (payload: CreatePlatformReleasePayload) =>
    platformRequest<{ release: PlatformReleaseRecord }>(identityAdmin + 'platform/releases', undefined, payload),
  updateBackupStatus: (payload: UpdatePlatformBackupStatusPayload) =>
    platformRequest<PlatformBackupHealthReport>(
      identityAdmin + 'platform/backups',
      undefined,
      payload,
      undefined,
      'PUT',
    ),
  previewTelemetry: () => platformRequest<TelemetryReport>(telemetryUrl + '/preview', undefined, { level: 1 }),
  sendTelemetry: () => platformRequest<TelemetryReport>(telemetryUrl + '/send', undefined, {}),
  async listTelemetryReports(signal?: AbortSignal) {
    const { items } = await platformRequest<{ items: TelemetryReport[] }>(telemetryUrl + '/reports', signal);
    if (!Array.isArray(items)) throw Error('缺少遥测记录');
    return items;
  },
  approve: (id: string) =>
    platformRequest<{ release: PlatformReleaseRecord }>(
      identityAdmin + 'platform/releases/' + encodeURIComponent(id) + '/approve',
      undefined,
      {},
    ),
  async saveTelemetry(input: Pick<TelemetryConfig, 'level' | 'dataAgreementRef'>) {
    await platformRequest(telemetryUrl, undefined, input, undefined, 'PUT');
  },

  load: async () => (await platformRequest<SettingsResponse>(platformSettings)).settings,
  save: async (input: object) =>
    (await platformRequest<SettingsResponse>(platformSettings, undefined, input, undefined, 'PUT')).settings,
  test: async (recipientEmail: string, channel: 'email' | 'feishu' = 'email') => {
    await platformRequest(platformSettings + '/notifications/test', undefined, {
      channel,
      ...(channel === 'email' ? { recipientEmail } : {}),
    });
  },
};
async function loadQuota(request: ReturnType<typeof scopedRequest>, session: PortalAuthSession, signal: AbortSignal) {
  const { items } = await request<{ items: BudgetUsage[] }>('/api/governance/v1/budgets', signal);
  const visible = items.filter(({ policy }) => policy.orgId === session.orgId && policy.monthlyLimit > 0);
  const row =
    visible.find(({ policy }) => policy.scopeType === 'team' && policy.scopeRefId === session.teamId) ??
    visible.find(({ policy }) => policy.scopeType === 'organization' && policy.scopeRefId === session.orgId);
  return row && Number.isFinite(row.usagePct) ? row : undefined;
}
const createPortalApi = (request: ReturnType<typeof scopedRequest>, auditTeam?: string | null) => ({
  operations: <T>(url: string, method?: 'POST' | 'PUT' | 'DELETE' | 'PATCH', body?: object, signal?: AbortSignal) =>
    request<T>(url, signal, body, undefined, method),
  loadOrgExecutionPolicy: (signal: AbortSignal) =>
    request<OrganizationExecutionPolicyResponse>('/api/orchestration/v1/organization/execution-policy', signal),
  saveOrgExecutionPolicy: (value: Partial<OrganizationExecutionPolicy>) =>
    request<OrganizationExecutionPolicyResponse>(
      '/api/orchestration/v1/organization/execution-policy',
      undefined,
      value,
      undefined,
      'PUT',
    ),
  loadExecutionPolicy: (id: string, signal: AbortSignal) =>
    request<TeamExecutionPolicyResponse>(
      '/api/orchestration/v1/teams/' + encodeURIComponent(id) + '/execution-policy',
      signal,
    ),
  saveExecutionPolicy: (id: string, value: Partial<TeamExecutionPolicy> & { maxPendingDecisions?: number }) =>
    request<TeamExecutionPolicyResponse>(
      '/api/orchestration/v1/teams/' + encodeURIComponent(id) + '/execution-policy',
      undefined,
      value,
      undefined,
      'PUT',
    ),
  async verifyOrganizationAudit(orgId: string, signal: AbortSignal) {
    const platform = orgId === PLATFORM_ORG_ID;
    const result = await (platform ? platformRequest : request)<AuditChainVerificationSummary>(
      '/api/governance/v1/audit/verify',
      signal,
      { chain: platform ? 'platform' : 'organization' },
    );
    if (result.chainOrgId !== orgId) throw Error('审计校验范围不匹配');
    return result;
  },
  async queryOrganizationAudit(orgId: string, filters: AuditPageFilters, signal: AbortSignal, cursorSeq?: number) {
    const { conditions, includeSummary, ...range } = filters;
    const chain = orgId === PLATFORM_ORG_ID ? 'platform' : 'organization';
    const result = await (chain === 'platform' ? platformRequest : request)<{
      chainOrgId: string;
      items: GovernanceAuditEventView[];
      summary?: AuditSummary;
      teams?: { teamId: string; name: string }[];
      nextCursorSeq: number | null;
    }>(
      (auditTeam
        ? '/api/governance/v1/teams/' + encodeURIComponent(auditTeam) + '/audit/events?'
        : '/api/governance/v1/audit?') +
        new URLSearchParams({
          ...range,
          ...(includeSummary && cursorSeq === undefined ? { includeSummary: 'true' } : {}),
          ...(conditions ? { conditions: JSON.stringify(conditions) } : {}),
          chain,
          order: 'desc',
          limit: '100',
          ...(cursorSeq === undefined ? {} : { cursorSeq: String(cursorSeq) }),
        }).toString(),
      signal,
    );
    if (result.chainOrgId !== orgId) throw Error('审计查询范围不匹配');
    const items: GovernanceAuditEventView[] = result.items
      .filter((e) => e.orgId === orgId && (!auditTeam || e.teamId === auditTeam))
      .map((e) => ({ ...e, chain, summaryText: e.action }));
    return {
      items,
      nextCursorSeq: result.nextCursorSeq ?? null,
      ...(result.summary ? { summary: result.summary } : {}),
      ...(chain === 'organization' && result.teams ? { teams: result.teams } : {}),
    };
  },
  async downloadOrganizationAudit(
    orgId: string,
    format: 'csv' | 'json',
    filters?: AuditPageFilters & { cursorSeq?: number },
  ) {
    const result = await (orgId === PLATFORM_ORG_ID ? platformRequest : request)<{
      chainOrgId: string;
      content: string;
      recordCount: number;
      format: string;
      hasMore?: boolean;
      nextCursorSeq?: number | null;
    }>(
      auditTeam
        ? '/api/governance/v1/teams/' + encodeURIComponent(auditTeam) + '/audit/export'
        : '/api/governance/v1/audit/export',
      undefined,
      {
        ...filters,
        order: 'desc',
        chain: orgId === PLATFORM_ORG_ID ? 'platform' : 'organization',
        format,
      },
    );
    if (result.chainOrgId !== orgId || result.format !== format) throw Error('审计导出范围不匹配');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([result.content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }),
    );
    link.download = (auditTeam ? 'team' : orgId === PLATFORM_ORG_ID ? 'platform' : 'organization') + '-audit.' + format;
    try {
      link.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
    if (result.hasMore && result.nextCursorSeq)
      return { count: result.recordCount, nextCursorSeq: result.nextCursorSeq };
    return result.recordCount;
  },
  about: (signal: AbortSignal) => request<AboutFasrunResponse>(identityAdmin + 'about', signal),
  async moreWorks(
    session: PortalAuthSession,
    member: string,
    cursor: string | null,
    signal: AbortSignal,
    query?: string,
    filterAst?: string,
  ) {
    const params = new URLSearchParams({ summary: '1' });
    if (filterAst) params.set('filterAst', filterAst);
    if (cursor) params.set('cursor', cursor);
    if (query) params.set('q', query);
    const page = await request<WorkPage>(works + '?' + params.toString(), signal);
    return {
      workList: workRows(session, member, page.items, []).workList,
      workCursor: page.hasMore === false ? null : (page.nextCursor ?? null),
      workScopeVersion: page.scopeVersion,
    };
  },
  async refreshWorks(
    session: PortalAuthSession,
    current: { member: string; permissions: ReadonlySet<string>; proactiveObservations?: ProactiveObservationRecord[] },
    signal: AbortSignal,
  ) {
    const team = session.teamId ? '?teamId=' + encodeURIComponent(session.teamId) : '';
    const [access, rows, todos, proactiveObservations] = await Promise.all([
      request<MemberPermissionsResponse>(me + 'permissions' + team, signal),
      request<WorkPage>(works + '?summary=1', signal),
      request<{ items: TodoItem[] }>(entry + 'todos' + team, signal),
      current.permissions.has('work.view')
        ? loadObservations(request, session, signal).catch(() => current.proactiveObservations)
        : undefined,
    ]);
    const permissions = await workbenchPermissions(session, access, request, signal);
    if (permissions.size !== current.permissions.size || [...permissions].some((p) => !current.permissions.has(p)))
      throw Error('权限已更改，请刷新页面。');
    return {
      ...workRows(session, current.member, rows.items, todos.items),
      proactiveObservations,
      workCursor: rows.nextCursor ?? null,
      workScopeVersion: rows.scopeVersion,
      activeWorks: rows.activeWorks,
    };
  },
  async workSummary(session: PortalAuthSession, member: string, id: string, signal: AbortSignal) {
    const item = await request<Work>(works + '/' + encodeURIComponent(id) + '?summary=1', signal);
    if (item.id !== id && (!/^WRK-\d+$/.test(id) || item.workKey !== id)) throw Error('无效的工作编号');
    return workRows(session, member, [], [], item).work!;
  },
  async search(orgId: string, teamId: string | null, q: string, signal: AbortSignal) {
    const params = new URLSearchParams({ q });
    if (teamId) params.set('teamId', teamId);
    const result = await request<{ groups: { items: SearchItem[] }[] }>(
      '/api/entry/v1/search?' + params.toString(),
      signal,
    );
    return result.groups.flatMap((group) => group.items.map((item) => ({ ...item, orgId, path: destination(item) })));
  },
  async recent(signal: AbortSignal) {
    const recent = await request<
      Omit<SearchState['recentSearch'], 'recentVisits'> & {
        recentVisits: (SearchState['recentSearch']['recentVisits'][number] & { target?: SearchItem })[];
      }
    >('/api/entry/v1/search/recent?limit=8', signal);
    return {
      ...recent,
      targets: recent.recentVisits.flatMap((v) =>
        'target' in v && v.target ? [{ ...v.target, path: destination(v.target) }] : [],
      ),
    };
  },
  visit: (entityType: string, entityId: string, entityTitle: string) =>
    request('/api/entry/v1/search/recent', undefined, { entityType, entityId, entityTitle }),
  searchTraces: (
    session: PortalAuthSession,
    filter: Parameters<typeof searchTraces>[2],
    signal: AbortSignal,
    fromMs?: number,
  ) => searchTraces(session, <T>(url: string) => request<T>(url, signal), filter, fromMs),
  loadTrace: (id: string, signal: AbortSignal) =>
    request<TraceDetailResponse>('/api/insight/v1/traces/' + encodeURIComponent(id), signal),
  analytics: (offset: number | DateRange, signal: AbortSignal) =>
    request<NonNullable<PersonalAnalyticsPageProps['report']>>(insightQuery('analytics', offset), signal),
  activity: (days: number | DateRange, signal: AbortSignal) => loadActivity(days, signal, request),
  specSource: catalogSource(request),
  usage: (teamId: string | null, signal: AbortSignal) =>
    request<NonNullable<AdminUsageInsightsPageProps['report']>>(
      '/api/insight/v1/usage' + (teamId ? '?teamId=' + encodeURIComponent(teamId) : ''),
      signal,
    ),
  exportUsage: (teamId: string | null) =>
    request<{ filename: string; csv: string; rowCount: number }>(
      '/api/insight/v1/usage/export',
      undefined,
      teamId ? { teamId } : {},
    ),
  costs: (offset: number | DateRange, signal: AbortSignal) =>
    request<NonNullable<PersonalCostsPageProps['report']>>(insightQuery('costs', offset), signal),
  saveBudget: (policy: object) => request<void>('/api/governance/v1/budgets', undefined, policy),
  adminLists: (session: PortalAuthSession, signal: AbortSignal) =>
    adminLists(session, <T>(url: string) => request<T>(url, signal)),
  gateMetrics: (signal: AbortSignal) =>
    request<{ sampleCount: number; p95WaitMs: number; avgWaitMs: number }>('/api/insight/v1/metrics/gates', signal),
  async runtime(session: PortalAuthSession, signal: AbortSignal, workbench?: 'home' | 'list') {
    const row = await request<Runtime>(
      entry + 'admin-runtime' + (workbench ? '?workbench=1' + (workbench === 'home' ? '&overview=1' : '') : ''),
      signal,
    );
    if (row.orgId !== session.orgId || row.memberId !== session.user.memberId || row.teamId !== session.teamId)
      throw Error('组织范围已更改，请刷新页面。');
    return row;
  },
  decideBudgetRelease: (releaseId: string, decision: 'approved' | 'rejected', reason?: string) =>
    request<{ dispatched: boolean }>('/api/orchestration/v1/dispatch/budget-release', undefined, {
      releaseId,
      decision,
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    }),
  reorder: (orderedWorkIds: string[]) =>
    request('/api/orchestration/v1/dispatch/reorder', undefined, { orderedWorkIds }),
  summary: (signal: AbortSignal, session?: PortalAuthSession) =>
    session ? loadWorkbenchSummary(session, signal) : request<WorkbenchSummary>(entry + 'workbench-summary', signal),

  quota: (session: PortalAuthSession, signal: AbortSignal) => loadQuota(request, session, signal),
  proposeLevel: (policy: Policy, level: string) =>
    request(policyUrl + '/proposals', undefined, {
      targetPolicyId: policy.id,
      category: policy.category,
      scopeType: policy.scopeType,
      scopeRefId: policy.scopeRefId,
      name: policy.name,
      rulePayload: { ...policy.rulePayload, maxAutonomyLevel: level },
    }),
  proposeSecurityPolicy: (payload: object) => request(policyUrl + '/proposals', undefined, payload),
  decidePlugin: (
    id: string,
    plugin: NonNullable<GovernanceProposal['plugin']>,
    decision: 'approve' | 'reject',
    reason?: string,
  ) =>
    request(
      pluginsUrl + '/requests/' + encodeURIComponent(id) + (plugin.review ? '/security-review' : '/approve'),
      undefined,
      plugin.review
        ? { decision, notes: reason }
        : { decision, reason, ...(decision === 'approve' ? { permissionGrants: plugin.grants } : {}) },
    ),
  confirmSecurityPolicyProposal: (id: string, reason?: string) =>
    request(
      policyUrl + '/proposals/' + encodeURIComponent(id) + '/confirm',
      undefined,
      reason?.trim() ? { reason: reason.trim() } : {},
    ),
  rejectSecurityPolicyProposal: (id: string, reason?: string) =>
    request(
      policyUrl + '/proposals/' + encodeURIComponent(id) + '/reject',
      undefined,
      reason?.trim() ? { reason: reason.trim() } : {},
    ),
  convertProactiveObservation: (id: string, body: ConvertProactiveObservationPayload) =>
    request<ConvertProactiveObservationResult>(
      observationsUrl + '/' + encodeURIComponent(id) + '/convert',
      undefined,
      body,
    ),
  ignoreProactiveObservation: (id: string, body: IgnoreProactiveObservationPayload) =>
    request<{ observation: ProactiveObservationRecord }>(
      observationsUrl + '/' + encodeURIComponent(id) + '/ignore',
      undefined,
      body,
    ),
  async load(session: PortalAuthSession, path: string, id: string | null, signal: AbortSignal) {
    const get = <T>(url: string) => request<T>(url, signal);
    const list = async <T>(url: string, enabled: boolean) => (enabled ? (await get<{ items: T[] }>(url)).items : []);
    const team = session.teamId ? '?teamId=' + encodeURIComponent(session.teamId) : '';
    const [scopes, profile, access, orgAccess] = await Promise.all([
      get<PortalAuthSession['scopes']>(me + 'scopes'),
      get<MemberProfileResponse>(me + 'profile'),
      get<MemberPermissionsResponse>(me + 'permissions' + team),
      path === '/knowledge' && team ? get<MemberPermissionsResponse>(me + 'permissions') : undefined,
    ]);
    if (profile.member.orgId !== session.orgId) throw Error('组织范围已更改，请刷新页面。');
    const permissions = path.startsWith('/admin/')
      ? effectivePermissions(session, access)
      : await workbenchPermissions(session, access, request, signal, scopes);
    const governance =
      path === '/admin/security-policies' &&
      (permissions.has('policy.propose') ||
        permissions.has('policy.confirm') ||
        (!!session.teamId && (permissions.has('automation.manage') || permissions.has('merge.auto_rule'))));
    const scopeLabel = (row: Policy | Proposal) =>
      row.scopeType === 'organization'
        ? session.orgName
        : (row.scopeLabel ?? securityTeams.find((t) => t.teamId === row.scopeRefId)?.name ?? row.scopeRefId);
    const view = permissions.has('work.view');
    const repoPage = ['/repos', '/knowledge'].includes(path);
    const catalog =
      path === '/agent' || path === '/knowledge' || path === '/repos' || path === '/works/new' || path === '/works';
    const home = path === '/';
    const insights = permissions.has('insight.usage_view');
    const insightUrl = (page: string) => (home ? '/api/insight/v1/me/' + page + weeklyQuery() : insightQuery(page));
    const [
      settings,
      workPage,
      work,
      todos,
      proactiveObservations,
      processes,
      knowledgeProposals,
      templates,
      guidelines,
      caches,
      overview,
      mcpClients,
      budget,
      machines,
      costs,
      summary,
      analytics,
      activity,
      policies,
      policyQueue,
      pluginRequests,
      pluginCards,
      teamLayout,
    ] = await Promise.all([
      path === '/admin/integrations' && permissions.has('integration.manage')
        ? get<Options>(knowledge + 'repo-settings').catch(() => undefined)
        : view &&
            (repoPage ||
              path === '/agent' ||
              path === '/specs' ||
              path === '/insights/costs' ||
              path === '/' ||
              path === '/works/new' ||
              path === '/works' ||
              path === '/works/detail')
          ? get<Options>(knowledge + 'repo-settings')
          : undefined,
      view && (['/', '/works', '/todos', '/repos', '/agent'].includes(path) || (path === '/works/detail' && id))
        ? get<WorkPage>(
            ['/', '/works', '/works/detail', '/todos', '/agent'].includes(path) ? works + '?summary=1' : works,
          ).catch((error: unknown) => {
            if (path === '/works/detail') return undefined;
            throw error;
          })
        : undefined,
      view && path === '/works/detail' && id
        ? get<Work>(works + '/' + encodeURIComponent(id) + '?summary=1')
        : undefined,
      view && ['/', '/works', '/works/detail', '/todos'].includes(path)
        ? get<TodoPage>(entry + 'todos' + team)
        : undefined,
      view && (path === '/works' || (path === '/todos' && permissions.has('automation.manage')))
        ? loadObservations(request, session, signal).catch(() => [])
        : undefined,
      list<KnowledgeWebStateSnapshot['processTemplates'][number]>(
        knowledge + 'processes' + (path === '/knowledge' ? '?usage=30d' : ''),
        view && catalog,
      ).catch((error: unknown) => {
        if (path === '/works') return [];
        throw error;
      }),
      path === '/todos'
        ? list<ChangeProposal>(knowledge + 'change-proposals?status=pending', permissions.has('knowledge.edit')).catch(
            () => [],
          )
        : list<ChangeProposal>(knowledge + 'change-proposals', view && path === '/knowledge'),
      list<KnowledgeWebStateSnapshot['specTemplates'][number]>(
        knowledge + 'spec-templates',
        view && path === '/knowledge',
      ),
      list<KnowledgeWebStateSnapshot['guidelines'][number]>(knowledge + 'guidelines', view && path === '/knowledge'),
      list<Cache>(knowledge + 'fasfile', view && repoPage),
      permissions.has('integration.manage') && (repoPage || home || path === '/admin/integrations')
        ? get<ConnectorMetrics & { items: Integration[] }>(integrations)
        : undefined,
      list<McpClientView>(
        '/api/connect/v1/mcp-clients',
        permissions.has('integration.manage') && path === '/admin/open-access',
      ),
      home && insights && permissions.has('cost.view')
        ? loadQuota(request, session, signal).catch(() => null)
        : undefined,
      view && (path === '/machines' || home)
        ? get<MachineList>('/api/environment/v1/machines').catch((error: unknown) => {
            if (!home) throw error;
            return undefined;
          })
        : undefined,
      (path === '/insights/costs' && (insights || permissions.has('cost.view'))) ||
      (home && insights && permissions.has('cost.view'))
        ? get<PersonalCostsPageProps['report']>(insightUrl('costs')).catch((error: unknown) => {
            if (!home) throw error;
            return undefined;
          })
        : undefined,
      view && !path.startsWith('/admin/')
        ? loadWorkbenchSummary(session, signal, home, request).catch(() => undefined)
        : undefined,
      insights && path === '/insights/analytics'
        ? get<PersonalAnalyticsPageProps['report']>(insightUrl('analytics'))
        : undefined,
      home && insights
        ? get<PersonalActivityPageProps['report']>(insightUrl('activity')).catch(() => undefined)
        : insights && path === '/insights/activity'
          ? loadActivity(0, signal, request)
          : undefined,
      list<Policy>(policyUrl, governance),
      (path === '/todos' && permissions.has('policy.confirm')) || (governance && !session.teamId)
        ? get<{ items: Proposal[]; teams?: { teamId: string; name: string }[] }>(policyUrl + '/proposals').catch(
            (error: unknown) => {
              if (path === '/todos') return undefined;
              throw error;
            },
          )
        : undefined,
      list<PluginReviewRequestRecord>(
        pluginsUrl + '/requests',
        path === '/todos' && (permissions.has('plugin.approve') || permissions.has('plugin.security_review')),
      ),
      list<WorkbenchCard>(pluginsUrl + '/workbench-cards', home && view).catch(() => null),
      home && view && session.teamId
        ? get<{ layout: DashboardLayout | null }>(layoutUrl(session.teamId))
            .then((r) => r.layout)
            .catch(() => undefined)
        : undefined,
    ]);
    const proposals = policyQueue?.items ?? [];
    const securityTeams = policyQueue?.teams ?? scopes.adminScopes.find((o) => o.orgId === session.orgId)?.teams ?? [];
    validateSummary(session, summary);
    const workList = workPage?.items ?? [];
    const member = currentUserName(session.user, profile.member.name);
    const repositories = repositoryFields(settings, caches, session.teamId);
    const { repos } = repositories;
    const specs =
      view && (path === '/specs' || path === '/repos')
        ? (await catalogSource(request).summary(signal)).items.filter(
            (r) => !session.teamId || r.teamId === session.teamId,
          )
        : [];
    return {
      permissions,
      ...(proactiveObservations ? { proactiveObservations } : {}),
      ...(path === '/todos'
        ? {
            governanceProposals: [
              ...pluginInbox(pluginRequests, permissions, session.orgId),
              ...proposalInbox(session, member, proposals, knowledgeProposals),
            ],
          }
        : {}),
      pluginCards,
      teamLayout,
      canEditSharedKnowledge: effectivePermissions(session, orgAccess ?? access).has('knowledge.edit'),
      admin: await adminData(session, path, permissions, get, (url, body, method) =>
        request(url, undefined, body, undefined, method),
      ),
      securityProposals: proposals
        .filter((r) => r.scopeType !== 'organization' || r.scopeRefId === session.orgId)
        .map((r) => ({
          ...r,
          orgId: session.orgId,
          scopeLabel: scopeLabel(r),
          ruleSummary: r.rulePayload?.maxAutonomyLevel ?? r.name,
          proposedAt: r.createdAt,
          decisionReason: r.decisionReason ?? null,
        })),
      securityPolicies: policies
        .filter((p) => p.scopeType !== 'organization' || p.scopeRefId === session.orgId)
        .map((p) => ({
          ...p,
          orgId: session.orgId,
          scopeLabel: scopeLabel(p),
          ruleSummary: p.rulePayload.maxAutonomyLevel ?? p.name,
        })),
      baseline: policies.find(
        (p) =>
          p.scopeType === 'organization' &&
          p.scopeRefId === session.orgId &&
          p.category === 'content_exclusion' &&
          p.rulePayload.maxAutonomyLevel,
      ),
      securityTeams,
      summary,
      analytics,
      activity,
      costReport: costs,
      ...repositories,
      budget: budget ?? undefined,
      ...(budget === null ? { budgetUnavailable: true } : {}),
      machines:
        machines && session.teamId
          ? { ...machines, items: machines.items.filter((n) => machineInScope(n, session.teamId)) }
          : machines,
      costs: costs?.byRepository.filter((row) => !session.teamId || repos.some((repo) => repo.repo === row.key)),
      teams:
        (path === '/admin/integrations'
          ? scopes.adminScopes.find((o) => o.orgId === session.orgId)?.teams
          : undefined) ??
        scopes.workbenchScopes.find((o) => o.orgId === session.orgId)?.teams ??
        [],
      member,
      workCursor: workPage?.nextCursor ?? null,
      workScopeVersion: workPage?.scopeVersion,
      firstCursor: workPage?.nextCursor ?? null,
      firstPageSize: workList.length,
      teamPendingCapacity: session.teamId ? todos?.teamPendingCapacity : undefined,
      ...workRows(
        session,
        member,
        path === '/repos' && session.teamId ? workList.filter((w) => w.teamId === session.teamId) : workList,
        todos?.items ?? [],
        work,
        summary,
      ),
      processes,
      knowledgeProposals,
      templates,
      guidelines: guidelines.filter((g) => !session.teamId || !g.teamId || g.teamId === session.teamId),
      connections: overview?.items ?? [],
      overview,
      mcpClients,
      specs,
    };
  },
  registerAlertWebhook: (input: object) =>
    request<{ id: string; healthStatus: string }>(integrations + '/alert', undefined, input),
  register: (input: object, provider: IntegrationProvider = 'github') =>
    request<{ id: string } | { verified: true }>(integrations + '/' + provider, undefined, input),
  registerMcp: ({ clientId, name, description, allowedGroups, allowedScopes }: McpClientView) =>
    request('/api/connect/v1/mcp-clients', undefined, { clientId, name, description, allowedGroups, allowedScopes }),
  toggleMcp: (id: string, enabled: boolean) =>
    request('/api/connect/v1/mcp-clients/' + encodeURIComponent(id), undefined, { enabled }, undefined, 'PUT'),
  rotate: (id: string, input: RotationInput) =>
    request(integrations + '/' + encodeURIComponent(id) + '/rotate', undefined, input),
  enableConnector: (id: string) => request(integrations + '/' + encodeURIComponent(id) + '/enable', undefined, {}),
  testConnector: (id: string, input: ConnectorSettings) =>
    request(integrations + '/' + encodeURIComponent(id) + '/test', undefined, input),
  configureConnector: (id: string, input: ConnectorSettings) =>
    request(integrations + '/' + encodeURIComponent(id) + '/settings', undefined, input, undefined, 'PUT'),
  disableConnector: (id: string) => request(integrations + '/' + encodeURIComponent(id) + '/disable', undefined, {}),
  variables: (team?: string) =>
    request<{ items: RuntimeVariableView[] }>(
      '/api/connect/v1/runtime-variables' + (team ? '?teamId=' + encodeURIComponent(team) : ''),
    ),
  changeVariable: (change: RuntimeVariableInput | string, team?: string) => {
    const params = new URLSearchParams();
    if (team) params.set('teamId', team);
    if (typeof change === 'string') params.set('key', change);
    return request(
      '/api/connect/v1/runtime-variables?' + params.toString(),
      undefined,
      typeof change === 'string' ? undefined : change,
      undefined,
      typeof change === 'string' ? 'DELETE' : 'PUT',
    );
  },
  listPermissionRules: (signal?: AbortSignal) =>
    request<{ canAdmin: boolean; items: PermissionRule[] }>('/api/identity/v1/permission-rules', signal),
  updatePermissionRule: (key: string, body: { grantedRoles: string[]; enabled: boolean }) =>
    request('/api/identity/v1/permission-rules/' + encodeURIComponent(key), undefined, body, undefined, 'PUT'),
  resetPermissionRule: (key: string) =>
    request('/api/identity/v1/permission-rules/' + encodeURIComponent(key) + '/reset', undefined, {}),
  listSnapshots: (signal?: AbortSignal) =>
    request<{ items: BundleSnapshot[] }>('/api/governance/v1/config-bundles/snapshots', signal),
  rollbackSnapshot: (id: string) =>
    request<ConfigBundleDiff>(
      '/api/governance/v1/config-bundles/snapshots/' + encodeURIComponent(id) + '/rollback',
      undefined,
      {},
    ),
  listTasks: (signal?: AbortSignal) => request<{ items: TaskRow[] }>('/api/governance/v1/async-tasks?limit=30', signal),
  cancelTask: (id: string) =>
    request('/api/governance/v1/async-tasks/' + encodeURIComponent(id) + '/cancel', undefined, {}),
  exportBundle: () => request<object>('/api/governance/v1/config-bundles/export', undefined, {}),
  importBundle: (body: object, apply: boolean) =>
    request<ConfigBundleDiff>(
      '/api/governance/v1/config-bundles/' + (apply ? 'apply' : 'import-preview'),
      undefined,
      body,
    ),
  employees: async (signal: AbortSignal) =>
    (await request<{ items: CustomAssistantEmployee[] }>(entry + 'assistant/employees', signal)).items.filter((x) =>
      /^aem_/.test(x.id),
    ),
  employeeTools: async (signal: AbortSignal) =>
    (await request<{ items: EmployeeTool[] }>(entry + 'assistant/tools/catalog', signal)).items,
  saveEmployee: (input: Omit<CustomAssistantEmployee, 'id' | 'version'>, id?: string) =>
    request(
      entry + 'assistant/employees' + (id ? '/' + encodeURIComponent(id) : ''),
      undefined,
      input,
      undefined,
      id ? 'PATCH' : 'POST',
    ),
  deleteEmployee: (id: string) =>
    request(entry + 'assistant/employees/' + encodeURIComponent(id), undefined, undefined, undefined, 'DELETE'),
  personaGuidelines: async (signal: AbortSignal) =>
    (await request<{ items: { id: string; title: string; teamId?: string }[] }>(knowledge + 'guidelines', signal))
      .items,
  personaSettings: (scope: string, settings?: OrganizationPersonas | TeamPersonas, signal?: AbortSignal) =>
    request<OrganizationPersonas | TeamPersonas>(
      entry + 'assistant/personas/settings/' + encodeURIComponent(scope),
      signal,
      settings,
      undefined,
      settings ? 'PUT' : undefined,
    ),
  syncSources: () =>
    request<{
      items: (ConnectorMappings & { id: string; name: string; scope: string[]; provider: IntegrationProvider })[];
    }>(integrations + '/sync-sources'),
  teamBinding: (id: string, teamId: string, binding?: ExternalSourceTeamBinding) =>
    request<{ binding: ExternalSourceTeamBinding | null }>(
      integrations + '/' + encodeURIComponent(id) + '/team-bindings/' + encodeURIComponent(teamId),
      undefined,
      binding,
      undefined,
      binding ? 'PUT' : undefined,
    ),
  discoverSchema: (id: string) =>
    request<{ fields: { name: string; enumValues?: string[] }[]; fallback: boolean; warning?: string }>(
      integrations + '/' + encodeURIComponent(id) + '/discover-schema',
      undefined,
      {},
    ),
  previewMapping: (id: string, input: MappingPreviewInput) =>
    request<MappingPreviewResult>(integrations + '/' + encodeURIComponent(id) + '/mappings/preview', undefined, input),
  saveMappings: (id: string, input: ConnectorMappings) =>
    request(integrations + '/' + encodeURIComponent(id) + '/mappings', undefined, input, undefined, 'PUT'),
  verify: (id: string) => request(integrations + '/' + encodeURIComponent(id) + '/verify', undefined, {}),
  async loadRepositories(session: PortalAuthSession, signal: AbortSignal) {
    const [settings, caches, summary, health] = await Promise.all([
      request<Options>(knowledge + 'repo-settings', signal),
      request<{ items: Cache[] }>(knowledge + 'fasfile', signal),
      loadWorkbenchSummary(session, signal, false, request),
      catalogSource(request).summary(signal),
    ]);
    validateSummary(session, summary);
    return {
      ...repositoryFields(settings, caches.items, session.teamId),
      summary,
      specs: health.items.filter((r) => !session.teamId || r.teamId === session.teamId),
    };
  },
  connect: (input: object) =>
    request<{ specCount: number; traceVerified: boolean }>(knowledge + 'repos/connect', undefined, input),
  machineRuns: async (id: string, signal: AbortSignal) =>
    (await request<{ items: MachineRun[] }>('/api/environment/v1/machines/' + encodeURIComponent(id) + '/runs', signal))
      .items,
  machinePool: (signal: AbortSignal, includeRevoked = false) =>
    request<MachineList>('/api/environment/v1/machines' + (includeRevoked ? '?includeRevoked=1' : ''), signal),
  nodeAction: (id: string, action: 'pause' | 'resume' | 'revoke', reason?: string) =>
    request('/api/environment/v1/nodes/' + encodeURIComponent(id) + '/admin-action', undefined, { action, reason }),
  pollMachines: async (signal: AbortSignal) =>
    (await request<MachineList>('/api/environment/v1/machines', signal)).items,
  machineJoinToken: (teamId: string | null) =>
    request<{ token: string; expiresAt: string }>('/api/environment/v1/machines/join-token', undefined, { teamId }),
  machineSave: (id: string, input: Parameters<NonNullable<MemberMachinesPageProps['onSave']>>[1]) =>
    request(
      '/api/environment/v1/machines/' + encodeURIComponent(id) + '/settings',
      undefined,
      input.paused === undefined ? input : { paused: input.paused, revision: input.revision },
      undefined,
      'PATCH',
    ),
  machineRemove: (id: string, revision: number, reason: string) =>
    request('/api/environment/v1/machines/' + encodeURIComponent(id) + '/remove', undefined, {
      confirmed: true,
      reason,
      revision,
    }),
  saveProcess: (input: object) => request(knowledge + 'processes', undefined, input),
  saveTemplate: (input: object) => request(knowledge + 'spec-templates', undefined, input),
  saveGuideline: (input: object) => request(knowledge + 'guidelines', undefined, input),
  reviewProposal: (id: string, decision: 'approve' | 'reject', reviewNote: string) =>
    request(
      knowledge + 'change-proposals/' + encodeURIComponent(id) + '/' + decision,
      undefined,
      reviewNote ? { reviewNote } : {},
    ),
  codeMap: (repo: string, signal: AbortSignal) =>
    request<CodeMapQueryResult | null>(knowledge + 'code-map?' + new URLSearchParams({ repo }).toString(), signal),
  updateMap: (repo: string) => request(knowledge + 'code-map/update', undefined, { repo }),
  onboard: (repo: string, gateTimeoutHours: number) =>
    request<{ workKey: string; onboarding: { capabilityCount: number } }>(knowledge + 'onboarding/draft', undefined, {
      repo,
      gateTimeoutHours,
    }),
  unbind: (repo: string) =>
    request<void>(
      knowledge + 'repo-settings?' + new URLSearchParams({ repo }).toString(),
      undefined,
      undefined,
      undefined,
      'DELETE',
    ),
  configure: (input: object) => request(knowledge + 'repo-settings', undefined, input, undefined, 'PUT'),
  sync: (repo: string) =>
    request<{ specCount: number; traceVerified: boolean }>(knowledge + 'repos/sync', undefined, { repo }),
  pull: (id: string, repo: string) =>
    request<{ accepted: number; pending: number; duplicates: number; reason?: string; profileUrl?: string }>(
      integrations + '/' + encodeURIComponent(id) + '/sync-issues',
      undefined,
      { repo },
    ),
  async workRequiredChecks(this: void, repo: string, signal: AbortSignal) {
    const { fasfile } = await request<{ fasfile: Cache }>(
      knowledge + 'fasfile?repo=' + encodeURIComponent(repo),
      signal,
    );
    if (fasfile.repo !== repo) return null;
    // buildFasfileConstraintsSummary serializes array-valued gates as JSON in this section.
    const summary = fasfile.parsedSummary.constraintsSummary;
    if (typeof summary !== 'string') return null;
    const sections = summary.split(/^## /m).filter((section) => section.startsWith('Quality Gates\n'));
    if (sections.length !== 1) return null;
    const lines = sections[0]!.split('\n').filter((line) => line.startsWith('- required_checks: '));
    if (lines.length !== 1) return null;
    try {
      const checks: unknown = JSON.parse(lines[0]!.slice('- required_checks: '.length));
      return Array.isArray(checks) &&
        checks.every((item): item is string => typeof item === 'string' && item.trim().length > 0)
        ? [...new Set(checks)]
        : null;
    } catch {
      return null;
    }
  },
  async workSpecReferences(this: void, repo: string, signal: AbortSignal) {
    const catalog = await request<Awaited<ReturnType<CatalogSource['load']>>['catalog']>(
      specRoot + 'catalog?repo=' + encodeURIComponent(repo),
      signal,
    );
    if (catalog.repo !== repo) throw Error('仓库范围已改变');
    return catalog.capabilities.flatMap((c) => c.requirements.map(({ id, title }) => ({ id, title })));
  },
  async workScheduleAccount(
    scope: { orgId: string; teamId: string; repo: string; projectId: string; id: string },
    signal: AbortSignal,
  ) {
    type Schedule = typeof scope & { enabled: boolean; serviceAccountId: string };
    const { items } = await request<{ items: Schedule[] }>(
      '/api/orchestration/v1/schedules?' + new URLSearchParams({ teamId: scope.teamId }).toString(),
      signal,
    );
    const rule = items.find(
      (r) =>
        r.enabled &&
        r.id === scope.id &&
        r.orgId === scope.orgId &&
        r.teamId === scope.teamId &&
        r.repo === scope.repo &&
        r.projectId === scope.projectId,
    );
    return rule?.serviceAccountId || null;
  },
  workCreateOptions: (teamId: string, repo: string, signal: AbortSignal) =>
    request<Awaited<ReturnType<NonNullable<CreateWorkPageProps['loadOptions']>>>>(
      '/api/orchestration/v1/work-create-options?' + new URLSearchParams({ teamId, repo }).toString(),
      signal,
    ),
  steer: (id: string, runId: string, text: string) =>
    request<{ messageId: string; sentAt: string; status: 'sent' | 'deferred' }>(
      works + '/' + encodeURIComponent(id) + '/runs/' + encodeURIComponent(runId) + '/steer',
      undefined,
      { text },
    ),
  continueTask: (id: string, taskId: string) =>
    request<{ workId: string }>(works + '/' + encodeURIComponent(id) + '/continue-task', undefined, { taskId }),
  create: (input: object, key: string) => request<{ work: Work }>(works, undefined, input, key),
  editableWork: (id: string, signal: AbortSignal) =>
    request<Omit<Work, 'launch'> & { launch?: CreateWorkFormValues['launch'] }>(
      works + '/' + encodeURIComponent(id) + '?edit=1',
      signal,
    ),
  editWork: (
    id: string,
    input: { version: number } & Parameters<NonNullable<CreateWorkPageProps['edit']>['save']>[0],
  ) =>
    request<{ id: string; version: number }>(
      works + '/' + encodeURIComponent(id) + '/details',
      undefined,
      input,
      undefined,
      'PUT',
    ),
  intervene: (id: string, action: string) =>
    request<void>(works + '/' + encodeURIComponent(id) + '/' + action, undefined, {}),
  runLogs: async (id: string, runId: string, signal: AbortSignal) =>
    (
      await request<{ items: { seq: number; text: string; stream: string }[] }>(
        works + '/' + encodeURIComponent(id) + '/runs/' + encodeURIComponent(runId) + '/logs',
        signal,
      )
    ).items,
  saveTemplateModels: (id: string, version: number, config: object) =>
    request(
      '/api/environment/v1/templates/' + encodeURIComponent(id) + '/models',
      undefined,
      { ...config, version },
      undefined,
      'PUT',
    ),
  returnForRepair: (id: string, runId: string, reason: string) =>
    request(works + '/' + encodeURIComponent(id) + '/return-for-repair', undefined, { runId, reason }),
  reviewPr: (id: string) => request(works + '/' + encodeURIComponent(id) + '/review', undefined, {}),
  repairPr: (id: string, override?: Parameters<NonNullable<WorkContext['repairPr']>>[0], reason?: string) =>
    request(works + '/' + encodeURIComponent(id) + '/repair-pr', undefined, { override, reason }),
  repairOptions: (id: string, signal: AbortSignal) =>
    request<Pick<Awaited<ReturnType<NonNullable<CreateWorkPageProps['loadOptions']>>>, 'nodes'>>(
      works + '/' + encodeURIComponent(id) + '/repair-options',
      signal,
    ),
  syncPr: (id: string) =>
    request<Pick<WorkContext, 'reviewPrs'>>(works + '/' + encodeURIComponent(id) + '/sync-pr', undefined, {}),
  previewVerification: (input: VerificationPreviewRequest) =>
    request<VerificationPreviewResult>(experiments + '/preview-verification', undefined, input),
  getWorkExperiment: (workId: string, signal?: AbortSignal) =>
    request<NonNullable<WorkContext['experiment']> | null>(
      experiments + '/by-work/' + encodeURIComponent(workId),
      signal,
    ),
  getExperimentAttemptDetail: (id: string, no: number) =>
    request<ExperimentAttemptDetail>(experimentPath(id) + '/attempts/' + String(no)),
  sendExperimentCommand: (id: string, command: 'pause' | 'resume' | 'abort') =>
    request<void>(experimentPath(id) + '/command', undefined, { command }),
  injectExperimentGuidance: (id: string, slot: number, guidance: string) =>
    request<void>(experimentPath(id) + '/branches/' + String(slot) + '/guidance', undefined, { guidance }),
  promoteExperimentReview: (id: string, note: string) =>
    request<void>(experimentPath(id) + '/promote-review', undefined, { note }),
  async inbox(signal: AbortSignal, teamId?: string | null) {
    const items: InboxLink[] = [];
    const params = new URLSearchParams({ limit: '100', mineOnly: 'true', ...(teamId ? { teamId } : {}) });
    for (;;) {
      const result = await request<{ items: InboxLink[]; nextCursor?: string | null }>(
        entry + 'inbox?' + params.toString(),
        signal,
      );
      items.push(...result.items);
      if (!result.nextCursor || result.nextCursor === params.get('cursor')) return items;
      params.set('cursor', result.nextCursor);
    }
  },
  workSession: (id: string, signal: AbortSignal) =>
    request<WorkSessionSnapshot>(entry + 'works/' + encodeURIComponent(id) + '/session', signal),
  sendSession: (id: string, message: string, mentions: readonly string[]) =>
    request<SendAssistantMessageResult>(entry + 'sessions/' + encodeURIComponent(id) + '/messages', undefined, {
      message,
      mentions,
    }),
  readSession: (id: string, lastReadMessageId: string) =>
    request(entry + 'sessions/' + encodeURIComponent(id) + '/read', undefined, { lastReadMessageId }),
  sessionMembers: (team: string, signal: AbortSignal) =>
    request<{ orgId: string; teamId: string; members: { id: string; name: string; status?: string }[] }>(
      '/api/identity/v1/teams/' + encodeURIComponent(team) + '/directory',
      signal,
    ),
  takeover: (id: string, note: string) =>
    request(works + '/' + encodeURIComponent(id) + '/takeover', undefined, { note }),
  handback: (id: string, note: string) =>
    request(works + '/' + encodeURIComponent(id) + '/handback', undefined, { note }),
  workContext: (id: string, signal: AbortSignal) =>
    request<WorkContext>(works + '/' + encodeURIComponent(id) + '?context=1', signal),
  resolve: (
    id: string,
    selectedOptionId: string | undefined,
    decision: string,
    answerText?: string,
    confirmedRisk = false,
    formData?: Record<string, string | number | boolean>,
    additionalContext?: string,
    targetNodeId?: string,
  ) =>
    request<{ resolvedTodos?: TodoItem[]; syncResults?: { channel: string; synced: boolean }[] }>(
      entry + 'todos/' + encodeURIComponent(id) + '/resolve',
      undefined,
      {
        ...(confirmedRisk ? { confirmedRisk } : {}),
        ...(formData ? { formData } : {}),
        selectedOptionId,
        answerText,
        ...(additionalContext ? { additionalContext } : {}),
        ...(targetNodeId ? { targetNodeId } : {}),
        decision: ['approve', 'reject', 'adopt_recommendation', 'route_back', 'add_context_rerun'].includes(decision)
          ? decision
          : 'answer',
        channel: 'workbench',
      },
    ),
  // EventSource does not expose HTTP status. Probe with the same scope as the failed stream.
  async canReconnectNotifications(session: Pick<PortalAuthSession, 'orgId' | 'teamId'>, signal: AbortSignal) {
    const response = await fetch(entry + 'notifications?limit=1', {
      signal,
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'x-fasrun-surface': 'workbench',
        'x-fasrun-expected-org-id': session.orgId,
        'x-fasrun-expected-team-id': session.teamId ?? '',
      },
    }).catch(() => undefined);
    if (signal.aborted) return false;
    if (!response) return true;
    if (response.status === 401) unauthorized();
    if (response.status === 409 && (await response.text()).includes('portal.scope_changed') && !signal.aborted)
      window.dispatchEvent(new Event('fasrun:scope-changed'));
    return response.ok || response.status >= 500;
  },
  notifications: async (session: PortalAuthSession, signal: AbortSignal, params: URLSearchParams) => {
    const response = await request<{
      items: NotificationItem[];
      counts?: NotificationCounts;
      nextCursor?: string | null;
    }>(entry + 'notifications' + (params.size ? '?' + params.toString() : ''), signal);
    return {
      ...response,
      items: response.items.filter(
        (item) => item.orgId === session.orgId && item.recipientMemberId === session.user.memberId,
      ),
    };
  },
  undoRead: (ids: string[]) => request(entry + 'notifications/unread', undefined, { ids }),
  readAll: (filter: object) =>
    request<{ updatedIds: string[]; updatedCount: number; unreadCount: number }>(
      entry + 'notifications/read-all',
      undefined,
      filter,
    ),
  unread: (id: string) =>
    request<NotificationItem>(entry + 'notifications/' + encodeURIComponent(id) + '/unread', undefined, {}),
  archive: (id: string, archived = true) =>
    request<NotificationItem>(entry + 'notifications/' + encodeURIComponent(id) + '/archive', undefined, { archived }),
  save: (id: string, saved: boolean) =>
    request<NotificationItem>(entry + 'notifications/' + encodeURIComponent(id) + '/save', undefined, { saved }),
  read: (id: string) =>
    request<NotificationItem>(entry + 'notifications/' + encodeURIComponent(id) + '/read', undefined, {}),
});
export const portalApi = createPortalApi(request);
// Bind requests to the page selection. Never mutate the cookie or another tab's workbench scope.
export const workbenchApi = (session: Pick<PortalAuthSession, 'orgId' | 'teamId'>) =>
  createPortalApi(
    scopedRequest({
      ...scopeHeaders(session, 'workbench'),
      'x-fasrun-workbench-team': session.teamId ?? 'all',
    }),
  );
export const adminApi = (session: Pick<PortalAuthSession, 'orgId' | 'teamId'>, auditTeam = session.teamId) =>
  createPortalApi(configRequest(session), auditTeam);
export type TenantData = Awaited<ReturnType<typeof portalApi.load>>;

export function createAssistantClient(session: PortalAuthSession, surface: AssistantSurface, allSurfaces = false) {
  const prefix = entry + 'assistant/';
  const url = (id: string) => prefix + 'conversations/' + encodeURIComponent(id);
  const belongs = (c: AssistantConversationRecord) =>
    c.scopeKind !== 'work_session' &&
    c.orgId === session.orgId &&
    c.ownerMemberId === session.user.memberId &&
    (c.surface === surface || (allSurfaces && (c.surface === 'workbench' || c.surface === 'admin'))) &&
    (c.contextRef.teamId ?? null) === session.teamId;
  const check = (conversation: AssistantConversationRecord, messages: readonly AssistantMessageRecord[]) => {
    if (
      !belongs(conversation) ||
      messages.some(
        (m) =>
          m.orgId !== session.orgId ||
          m.ownerMemberId !== session.user.memberId ||
          m.conversationId !== conversation.id,
      )
    )
      throw Error('会话范围已更改。');
  };
  return {
    employees: (page: string, signal: AbortSignal, teamId?: string) =>
      request<{
        items: {
          id: string;
          name: string;
          enabled?: boolean;
          slug?: string;
          recommendedPages: string[];
          shortcutTasks: AssistantShortcutTask[];
        }[];
      }>(
        prefix +
          'employees?' +
          new URLSearchParams({
            page,
            ...((session.teamId ?? teamId) ? { teamId: session.teamId ?? teamId! } : {}),
          }).toString(),
        signal,
      ),
    personas: (signal: AbortSignal) => request<{ enabled: AssistantPersonaId[] }>(prefix + 'personas', signal),
    async gateway(signal: AbortSignal) {
      const result = await request<{
        orgId: string;
        teamId: string | null;
        status: 'ready' | 'unconfigured' | 'select-team' | 'unavailable';
        models?: { provider: ExternalIntegrationView['provider']; modelId: string }[];
      }>(prefix + 'gateway', signal);
      if (result.orgId !== session.orgId || result.teamId !== session.teamId) throw Error('团队范围已更改。');
      if (result.status !== 'ready') return { status: result.status };
      if (!result.models?.length) throw Error('未找到团队模型。');
      return { status: 'ready' as const, models: result.models };
    },
    async history() {
      const result = await request<{ items: AssistantConversationRecord[] }>(prefix + 'conversations');
      return result.items.filter(belongs);
    },
    async conversation(id: string) {
      const data = await request<{ conversation: AssistantConversationRecord; messages: AssistantMessageRecord[] }>(
        url(id),
      );
      check(data.conversation, data.messages);
      if (data.conversation.id !== id) throw Error('会话已更改。');
      return data.messages;
    },
    async send(
      message: string,
      page: string,
      conversationId?: string,
      workId?: string,
      model?: { provider: ExternalIntegrationView['provider']; modelId: string },
      context?: Omit<AssistantContextRef, 'page' | 'teamId'>,
      untrustedContext?: readonly AssistantUntrustedContext[],
      targetSurface?: AssistantSurface,
      personaId?: AssistantPersonaId,
      employeeId?: string,
    ) {
      if (!session.teamId || !model) throw Error('请先选择团队模型。');
      const origin = targetSurface ?? surface;
      if (!allSurfaces && origin !== surface) throw Error('会话范围已更改。');
      const cmd = /^\/tool\s+(\S+)(?:\s+([\s\S]+))?$/.exec(message);
      const result = await request<SendAssistantMessageResult>(prefix + 'messages', undefined, {
        ...(employeeId ? { employeeId } : { personaId }),
        ...(cmd
          ? { message: '/tool ' + cmd[1], tool: { name: cmd[1], args: JSON.parse(cmd[2] ?? '{}') as unknown } }
          : { message }),
        conversationId,
        modelId: model.modelId,
        modelProvider: model.provider,
        surface: origin,
        contextRef: { ...context, page, teamId: session.teamId, workId: context?.workId ?? workId },
        untrustedContext,
      });
      check(result.conversation, [result.userMessage, result.assistantMessage]);
      if (result.conversation.surface !== origin || (conversationId && result.conversation.id !== conversationId))
        throw Error('会话已更改。');
      return result;
    },
    async decide(
      card: AssistantPendingActionCard,
      decision: 'confirm' | 'reject',
      overrideParameters?: AssistantOverrides,
    ) {
      const result = await request<ConfirmAssistantActionResult>(
        prefix + 'actions/' + encodeURIComponent(card.id) + '/confirm',
        undefined,
        {
          decision,
          confirmationToken: card.confirmationToken,
          ...(!card.source || card.source === 'builtin' ? { overrideParameters } : {}),
        },
      );
      if (
        result.actionId !== card.id ||
        result.kind !== card.kind ||
        result.status !==
          (decision === 'reject' ? 'rejected' : card.kind === 'draft_proposal' ? 'drafted' : 'confirmed')
      )
        throw Error('请重新查看会话以确认操作结果。');
      return result;
    },
  };
}

export type EmployeeTool = {
  name: string;
  title: string;
  description?: string;
  source: 'builtin' | 'workflow' | 'mcp' | 'plugin';
  readOnly: boolean;
  requiresSecondApprover?: boolean;
};
export function workflowStudioApi(session: Pick<PortalAuthSession, 'orgId' | 'teamId'>): WorkflowStudioApi {
  const call = configRequest(session),
    root = '/api/workflow/v1/';
  const path = (kind: string, id: string) => root + kind + '/' + encodeURIComponent(id);
  const list = async <T>(name: string, signal: AbortSignal) => (await call<{ items: T[] }>(root + name, signal)).items;
  return {
    definitions: (s) => list<StudioDefinition>('definitions', s),
    steps: (s) => list<CatalogStep>('catalog/steps', s),
    create: (body) => call(root + 'definitions', undefined, body),
    save: (id, graph) => call(path('definitions', id), undefined, { graph }, undefined, 'PATCH'),
    publish: (id) => call(path('definitions', id) + '/publish', undefined, {}),
    debug: (id, nodeId, mockVariables) =>
      call(path('definitions', id) + '/debug-node', undefined, { nodeId, mockVariables, dryRun: true }),
    start: (definitionId, inputs) => call(root + 'runs', undefined, { definitionId, inputs }),
    triggers: (s) => list<WorkflowTrigger>('triggers', s),
    createTrigger: (body) => call(root + 'triggers', undefined, body),
    toggle: (id, enabled) => call(path('triggers', id), undefined, { enabled }, undefined, 'PATCH'),
    removeTrigger: (id) => call(path('triggers', id), undefined, undefined, undefined, 'DELETE'),
    runs: (s) => list<StudioRun>('runs', s),
    detail: (id, s) => call(path('runs', id), s),
    command: (id, type) => call(path('runs', id) + '/command', undefined, { type }),
    subscribe(id, refresh, onError) {
      if (typeof EventSource === 'undefined') {
        const timer = setInterval(refresh, 5000);
        return () => clearInterval(timer);
      }
      const events = new EventSource(scopedStreamUrl(path('runs', id) + '/events', session));
      let failures = 0;
      let closed = false;
      const stop = () => {
        if (closed) return;
        closed = true;
        events.onmessage = null;
        events.onerror = null;
        events.close();
      };
      events.onmessage = () => {
        failures = 0;
        refresh();
      };
      events.onerror = () => {
        // EventSource hides the HTTP status. CLOSED also covers rejected credentials.
        if (events.readyState !== EventSource.CLOSED && ++failures < 3) return;
        stop();
        onError?.('实时连接已断开，请检查登录状态及团队权限后刷新运行。');
      };
      return stop;
    },
  };
}
