import type { PortalAuthSession } from '../../auth.js';
import type { NotificationItem, TodoItem } from '@fasrun/plugin-entry-common';
import type {
  AboutFasrunResponse,
  MemberPermissionsResponse,
  MemberProfileResponse,
} from '@fasrun/plugin-identity-common';

export const livePaths = [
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
  '/admin/integrations',
];
export interface WorkbenchSummary {
  orgId: string;
  memberId: string;
  teamId: string | null;
  activeWorks: number;
  pendingTodos: number;
  openDrifts: number;
  repositories: number;
  onlineNodes: number;
  totalNodes: number;
}
interface Analytics {
  personal: {
    receivedWorkCount: number;
    completedWorkCount: number;
    mergedPrCount: number;
    estimatedSavedHours: number;
  };
}
interface Activity {
  id: string;
  occurredAt: string;
  workId: string;
  summary: string;
  teamId: string;
}
export interface Work {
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
  defaultProcessTemplateId: string;
  defaultEnvTemplateId: string;
  autonomyLevel: string;
}
interface Template {
  id: string;
  name: string;
  description?: string;
  bodyMarkdown?: string;
}
interface Options {
  items: Repository[];
  environments: Template[];
  integrations: Record<string, string>;
}
interface Capability {
  capability: string;
  specPath: string;
  requirements: { id: string; title: string; body: string; scenarios: { id: string; title: string }[] }[];
}
interface Cache {
  repo: string;
  branch: string;
  commitSha: string;
  rawContent: string;
  parsedSummary: { constraintsSummary?: unknown };
}
interface Integration {
  id: string;
  provider: string;
  name: string;
  healthStatus: string;
  scope: string[];
  disabledAt: string | null;
}

const works = '/api/orchestration/v1/works',
  knowledge = '/api/knowledge/v1/',
  entry = '/api/entry/v1/',
  integrations = '/api/connect/v1/integrations',
  me = '/api/identity/v1/me/';
async function request<T>(url: string, signal?: AbortSignal, body?: object, key?: string): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'error',
    ...(signal ? { signal } : {}),
    ...(body
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const text = await response.text();
  if (!response.ok) {
    if (response.status === 401) throw Error('登录已过期，请刷新页面重新登录。');
    if (response.status === 403) throw Error('当前账号无此操作权限。');
    const detail = response.headers.get('content-type')?.includes('json')
      ? (JSON.parse(text) as { detail?: string }).detail
      : undefined;
    throw Error(detail || '请求失败，请检查接入配置后重试。');
  }
  return (text ? JSON.parse(text) : undefined) as T;
}
function weeklyQuery() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const day = (date: Date) =>
    [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join(
      '-',
    );
  return '?fromDate=' + day(monday) + '&toDate=' + day(today);
}
export const portalApi = {
  async load(session: PortalAuthSession, path: string, id: string | null, signal: AbortSignal) {
    const get = <T>(url: string) => request<T>(url, signal);
    const list = async <T>(url: string, enabled: boolean) => (enabled ? (await get<{ items: T[] }>(url)).items : []);
    const team = session.teamId ? '?teamId=' + encodeURIComponent(session.teamId) : '';
    const [scopes, profile, access] = await Promise.all([
      get<PortalAuthSession['scopes']>(me + 'scopes'),
      get<MemberProfileResponse>(me + 'profile'),
      get<MemberPermissionsResponse>(me + 'permissions' + team),
    ]);
    if (
      access.orgId !== session.orgId ||
      access.memberId !== session.user.memberId ||
      profile.member.orgId !== session.orgId
    )
      throw Error('组织范围已更改，请刷新页面。');
    const permissions = new Set(access.effective.permissions.filter((p) => p.allowed).map((p) => p.permission));
    const view = permissions.has('work.view');
    const repoPage = ['/repos', '/knowledge', '/specs', '/admin/integrations'].includes(path);
    const catalog = path === '/knowledge' || path === '/repos' || path === '/works/new';
    const home = path === '/';
    const insights = permissions.has('insight.usage_view');
    const insightUrl = (page: string) => '/api/insight/v1/me/' + page + weeklyQuery();
    const [
      settings,
      workList,
      work,
      todos,
      notifications,
      processes,
      templates,
      guidelines,
      caches,
      connections,
      about,
      costs,
      summary,
      analytics,
      activity,
    ] = await Promise.all([
      view && (repoPage || path === '/insights/costs' || path === '/' || path === '/works/new' || path === '/works')
        ? get<Options>(knowledge + 'repo-settings')
        : undefined,
      list<Work>(works, view && (path === '/' || path === '/works')),
      view && path === '/works/detail' && id ? get<Work>(works + '/' + encodeURIComponent(id)) : undefined,
      list<TodoItem>(entry + 'todos' + team, view && (path === '/' || path === '/todos')),
      list<NotificationItem>(entry + 'notifications', true),
      list<Template>(knowledge + 'processes', view && catalog),
      list<Template>(knowledge + 'spec-templates', view && path === '/knowledge'),
      list<{ title: string; contentMarkdown: string }>(knowledge + 'guidelines', view && path === '/knowledge'),
      list<Cache>(knowledge + 'fasfile', view && repoPage),
      list<Integration>(integrations, permissions.has('integration.manage') && (repoPage || home)),
      home || path === '/machines'
        ? get<AboutFasrunResponse>('/api/identity/v1/about').catch(() => undefined)
        : undefined,
      (home || path === '/insights/costs') && insights
        ? get<{ byRepository: { key: string; teamApiCostUsd: number }[] }>(insightUrl('costs')).catch(() => undefined)
        : undefined,
      view && !path.startsWith('/admin/')
        ? get<WorkbenchSummary>(entry + 'workbench-summary').catch(() => undefined)
        : undefined,
      insights && path === '/insights/analytics' ? get<Analytics>(insightUrl('analytics')) : undefined,
      list<Activity>(insightUrl('activity'), insights && path === '/insights/activity'),
    ]);
    if (
      summary &&
      (summary.orgId !== session.orgId ||
        summary.memberId !== session.user.memberId ||
        summary.teamId !== session.teamId)
    )
      throw Error('组织范围已更改，请刷新页面。');
    const repos = settings?.items ?? [];
    const specs =
      path === '/specs'
        ? await Promise.all(
            repos.map((r) =>
              get<{ repo: string; capabilities: Capability[] }>(
                '/api/spec/v1/current?repo=' + encodeURIComponent(r.repo),
              ),
            ),
          )
        : [];
    return {
      permissions,
      summary,
      analytics,
      activity: activity.filter((row) => !session.teamId || row.teamId === session.teamId),
      nodes: about?.memberNodes,
      costs: costs?.byRepository.filter((row) => !session.teamId || repos.some((repo) => repo.repo === row.key)),
      teams: scopes.workbenchScopes.find((o) => o.orgId === session.orgId)?.teams ?? [],
      member: profile.member.name,
      repos,
      envs: settings?.environments ?? [],
      bindings: settings?.integrations ?? {},
      workList,
      work,
      todos,
      notifications,
      processes,
      templates,
      guidelines,
      caches,
      connections,
      specs,
    };
  },
  register: (input: object) => request<{ id: string }>(integrations + '/github', undefined, input),
  verify: (id: string) => request(integrations + '/' + encodeURIComponent(id) + '/verify', undefined, {}),
  connect: (input: object) => request<{ specCount: number }>(knowledge + 'repos/connect', undefined, input),
  sync: (repo: string) => request<{ specCount: number }>(knowledge + 'repos/sync', undefined, { repo }),
  pull: (id: string, repo: string) =>
    request<{ accepted: number; pending: number; duplicates: number }>(
      integrations + '/' + encodeURIComponent(id) + '/sync-issues',
      undefined,
      { repo },
    ),
  create: (input: object, key: string) => request<{ work: Work }>(works, undefined, input, key),
  resolve: (id: string, selectedOptionId: string, decision: string) =>
    request(entry + 'todos/' + encodeURIComponent(id) + '/resolve', undefined, {
      selectedOptionId,
      decision: ['approve', 'reject', 'adopt_recommendation'].includes(decision) ? decision : 'answer',
      channel: 'workbench',
    }),
  read: (id: string) => request(entry + 'notifications/' + encodeURIComponent(id) + '/read', undefined, {}),
};
export type TenantData = Awaited<ReturnType<typeof portalApi.load>>;
