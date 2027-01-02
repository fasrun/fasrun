import { Button, useFasrunLocale, WORK_STATUS_CODES, type WorkStatusCode } from '@fasrun/ui';
import { ScopedTaskTray } from './TaskTray.js';
import { ScopeModelProvider, DeclarativeCardRenderer } from '@fasrun/frontend-app';
import { useMemo } from 'react';
import { gateWorkStatus, isArchivedWork } from '@fasrun/plugin-orchestration-web';
import { personName } from './member-display.js';
import { messages } from './messages.js';
import { WorkbenchHomePage, type WorkbenchHomePageProps } from '@fasrun/plugin-entry-web';
import type { PortalAuthSession } from '../auth.js';
import { dashboardApi, livePaths, type TenantData, type Work } from './api/portal-api.js';

import { WorkbenchPluginCards } from './WorkbenchPluginCards.js';
import { RuntimeOverview } from './RuntimeOverview.js';
import type { ExecutionScope, ExecutionRuntime } from './ExecutionScope.js';
type HomeState = WorkbenchHomePageProps['state'];
export function statusOf(status: string): WorkStatusCode {
  return (
    WORK_STATUS_CODES.find((code) => code === status) ??
    (status === 'waiting_human_gate' || status === 'failed' ? 'needs_human' : 'received')
  );
}

export function gateStatus(work: Work, pendingKind?: string): WorkStatusCode | undefined {
  if (isArchivedWork(work.status) || work.status === 'failed') return;
  if (work.progress?.mergeQueued || work.reviewPrs?.some((pr) => pr.status === 'merge_queued')) return 'merge_queued';
  return work.progress?.nextTaskId ? 'task_pending' : gateWorkStatus(work.progress?.gateKind ?? pendingKind);
}

interface TenantHomeProps {
  scope: ExecutionScope;
  exec: ExecutionRuntime;
  auto: boolean;
  toggle: (on: boolean) => void;
  refreshedAt?: number | undefined;
  onRefresh: () => void;
  openAssistant?: (() => void) | undefined;
  onOpenQuickCreate?: (() => void) | undefined;
  session: PortalAuthSession;
  data: TenantData;
  unreadCount: number;
  notifications: HomeState['notifications'];
  navigate: (path: string) => void;
  openWork: (id: string, tab?: 'executions') => void;
  onDirtyChange: (dirty: boolean) => void;
  resolve: (
    todoId: string,
    optionId: string | undefined,
    value: string,
    answer?: string,
    confirmedRisk?: boolean,
  ) => void;
  busy: boolean;
}
export function TenantHome({
  scope,
  exec,
  auto,
  toggle,
  refreshedAt,
  onRefresh,
  openAssistant,
  onOpenQuickCreate,
  session,
  data,
  unreadCount,
  notifications,
  navigate,
  openWork,
  onDirtyChange,
  resolve,
  busy,
}: TenantHomeProps) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const dashboard = useMemo(() => dashboardApi(session), [session]);
  const extensions = (data.pluginCards ?? []).map((item) => ({
    id: 'plugin:' + item.id,
    title: item.title,
    description: item.pluginName,
    defaultWide: item.card?.layout?.defaultSpan === 2 || item.card?.layout?.minSpan === 2,
    minWide: item.card?.layout?.minSpan === 2,
    content:
      item.card && item.installationId ? (
        <ScopeModelProvider
          value={{ permissions: new Set([...data.permissions, ...(item.actionPermissions ?? [])]), entityRef: item.id }}
        >
          <DeclarativeCardRenderer
            embedded
            pluginId={item.installationId}
            pluginName={item.pluginName}
            card={item.card}
            {...dashboard.bind(item)}
          />
        </ScopeModelProvider>
      ) : (
        <WorkbenchPluginCards data={{ ...data, pluginCards: [item] }} navigate={navigate} scope={scope} />
      ),
  }));
  const teamName = session.teamName ?? msg('全部团队');
  const overview = data.summary?.overview;
  const runs = new Map(overview?.runs.map((run) => [run.workId, run]));
  const gates = new Map(data.todos.filter((t) => t.status === 'pending').map((t) => [t.workId, t.kind]));
  const recent = [...data.workList].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const works: HomeState['works'] = recent.map((work) => {
    const gate = work.status === 'waiting_human_gate' ? gates.get(work.id) : undefined;
    const status = gateStatus(work, gate);
    return {
      id: work.id,
      key: work.workKey ?? '编号待同步',
      title: work.title,
      teamName: data.teams.find((team) => team.teamId === work.teamId)?.name ?? teamName,
      repository: work.repo ?? '',
      triggerMemberName: work.triggerMemberName ?? '—',
      status: status ?? (runs.has(work.id) && !isArchivedWork(work.status) ? 'executing' : statusOf(work.status)),
      lastExecutionFailed:
        !isArchivedWork(work.status) && (work.latestRun?.status === 'failed' || work.status === 'failed'),
    };
  });
  const repos = data.repos.map((repo) => ({
    id: repo.id,
    name: repo.repo,
    currentSpecsCount: overview?.repoStats?.[repo.repo]?.currentSpecs,
    openDriftsCount: overview?.repoStats?.[repo.repo]?.openDrifts,
    integrationName: { github: 'GitHub', gitlab: 'GitLab', gitee: 'Gitee', custom: 'Git' }[
      data.providers[repo.repo] ?? 'github'
    ],
    healthStatus: data.connections.find((item) => item.id === data.bindings[repo.repo])?.healthStatus ?? 'unknown',
    activeWorksCount:
      data.repositoryActivity[repo.repo]?.count ??
      works.filter((w) => w.repository === repo.repo && !isArchivedWork(w.status)).length,
  }));
  const visibleNodes = (data.machines?.items ?? []).filter((n) => n.status !== 'revoked');
  const nodes: HomeState['nodes'] = visibleNodes.map((n) => ({
    id: n.nodeId,
    hostname: n.hostname,
    ownerName: n.orgShared ? msg('组织共享') : (personName(n.ownerName) ?? (n.owned ? data.member : msg('团队共享'))),
    version: n.version,
    status: n.status === 'online' || n.status === 'busy' ? n.status : 'offline',
  }));
  const machines = new Map(
    visibleNodes.map((n) => [
      n.nodeId,
      {
        nodeCode: n.nodeCode,
        teams: n.servedTeams.join('、'),
        running: n.activeRuns ?? 0,
        max: n.maxConcurrency,
        paused: n.paused,
        versionState: n.status === 'incompatible' ? 'incompatible' : 'compatible',
        expiry: n.mtlsCertExpiresAt,
      },
    ]),
  );
  const completed = recent
    .filter((w) => w.status === 'completed')
    .map((w) => {
      const merged = w.progress?.mergedPr ?? w.reviewPrs?.find((pr) => pr.status === 'merged');
      return {
        id: w.id,
        key: w.workKey ?? msg('编号待同步'),
        title: w.title,
        pr: merged?.prNumber,
        mergedAt: merged?.mergedAt ?? undefined,
        mergeMethod: merged?.mergeMethod ?? undefined,
      };
    });
  const state: HomeState = {
    orgId: session.orgId,
    orgName: session.orgName,
    teamName,
    works,
    repos,
    nodes,
    todos: data.todos,
    unreadCount,
    notifications,
  };
  const canSeeCost = data.permissions.has('cost.view') && data.permissions.has('insight.usage_view');
  const costs = canSeeCost ? (data.costs?.map((row) => ({ repo: row.key, usd: row.teamApiCostUsd })) ?? null) : null;
  const budget = canSeeCost ? data.budget : undefined;
  const canAnswer = data.permissions.has('work.answer');
  return (
    <ScopeModelProvider value={{ orgId: session.orgId, activeTeamId: session.teamId, permissions: data.permissions }}>
      <WorkbenchHomePage
        teamId={session.teamId}
        teamLayout={data.teamLayout ?? null}
        saveTeamLayout={session.teamId && data.permissions.has('automation.manage') ? dashboard.save : undefined}
        extensionCards={extensions}
        executionControls={
          <>
            <ScopedTaskTray session={session} />
            {scope.filter}
            <Button
              variant="rimless"
              embedded
              type="button"
              className="hb-link"
              aria-pressed={auto}
              onClick={() => toggle(!auto)}
            >
              {auto ? '每 30 秒刷新 · 暂停' : '恢复自动刷新'}
            </Button>
          </>
        }
        executionOverview={
          <>
            <RuntimeOverview scope={scope} exec={exec} data={data} navigate={navigate} />
            {data.pluginCards === null && <p role="status">扩展卡片加载失败，请刷新重试。</p>}
          </>
        }
        state={state}
        refreshedAt={refreshedAt}
        onRefresh={onRefresh}
        openAssistant={openAssistant}
        onOpenQuickCreate={onOpenQuickCreate}
        getRun={(workId) => {
          const run = runs.get(workId);
          if (!run) return undefined;
          const progress = data.workList.find((w) => w.id === workId)?.progress;
          return {
            id: run.id,
            executor: run.executor,
            executionCode: run.executionCode,
            nodeCode: run.nodeCode,
            modelLabel: run.modelLabel,
            callMode: run.callMode,
            stageProgress: progress?.total ? { completed: progress.completed, total: progress.total } : undefined,
            durationMs: run.durationMs || (run.startedAt ? Math.max(0, Date.now() - Date.parse(run.startedAt)) : 0),
            progress: progress?.total ? progress.completed + '/' + progress.total : msg('执行中'),
            usage: '',
            open: () => openWork(workId, 'executions'),
          };
        }}
        busy={busy}
        memberId={session.user.memberId}
        memberName={data.member === '我' ? '' : data.member}
        onDirtyChange={onDirtyChange}
        onNavigate={navigate}
        canNavigate={(path) =>
          livePaths.includes(path.split('?')[0]!) &&
          (!path.startsWith('/insights/') || data.permissions.has('insight.usage_view')) &&
          (path !== '/insights/costs' || canSeeCost)
        }
        onOpenWork={openWork}
        cards={{
          costs,
          machines,
          completed,
          personalSubscriptionCalls: overview?.personalSubscriptionCalls,
          monthBudget: budget?.policy.monthlyLimit,
          monthSpent: budget?.teamApiSpendUsd,
          monthPercent: budget?.usagePct,
          openDrifts: data.summary?.openDrifts,
          activeWorks: data.summary?.activeWorks,
          currentSpecs: data.summary?.currentSpecs,
          overview: overview ?? null,
          activity: data.activity?.items?.filter((i) => !session.teamId || i.teamId === session.teamId).slice(0, 4),
          online: data.summary && { online: data.summary.onlineNodes, total: data.summary.totalNodes },
          machinesUnavailable: !data.machines,
          costsUnavailable: canSeeCost && !data.costs,
        }}
        actions={
          canAnswer
            ? {
                resolveTodo: ({ todoId, selectedOptionId, freeTextAnswer, confirmedRisk }) => {
                  const item = data.todos.find((t) => t.id === todoId);
                  if (item?.status !== 'pending') return;
                  if (!selectedOptionId && freeTextAnswer?.trim() && item.decisionCard.allowFreeTextAnswer) {
                    resolve(todoId, undefined, 'answer', freeTextAnswer.trim());
                    return;
                  }
                  const option = item?.decisionCard.options.find((o) => o.id === selectedOptionId);
                  if (option) resolve(todoId, option.id, option.value, freeTextAnswer, confirmedRisk);
                },
              }
            : {}
        }
      />
    </ScopeModelProvider>
  );
}
