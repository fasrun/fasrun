import { isArchivedWork } from '@fasrun/plugin-orchestration-web';
import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
import { WorkbenchHomePage, type WorkbenchHomePageProps } from '@fasrun/plugin-entry-web';
import { WORK_STATUS_CODES, type WorkStatusCode } from '@fasrun/ui';
import type { PortalAuthSession } from '../auth.js';
import { livePaths, type TenantData } from './api/portal-api.js';

type HomeState = WorkbenchHomePageProps['state'];
export function statusOf(status: string): WorkStatusCode {
  return (
    WORK_STATUS_CODES.find((code) => code === status) ??
    (status === 'waiting_human_gate' ? 'waiting_input' : status === 'failed' ? 'needs_human' : 'received')
  );
}

interface TenantHomeProps {
  refreshedAt?: number | undefined;
  onQuickJump?: (() => void) | undefined;
  session: PortalAuthSession;
  data: TenantData;
  notifications: HomeState['notifications'];
  navigate: (path: string) => void;
  openWork: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  resolve: (todoId: string, optionId: string | undefined, value: string, answer?: string) => void;
  busy: boolean;
}
export function TenantHome({
  refreshedAt,
  onQuickJump,
  session,
  data,
  notifications,
  navigate,
  openWork,
  onDirtyChange,
  resolve,
  busy,
}: TenantHomeProps) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const teamName = session.teamName ?? msg('全部团队');
  const overview = data.summary?.overview;
  const runs = new Map(overview?.runs.map((run) => [run.workId, run]));
  const gates = new Map(data.todos.filter((t) => t.status === 'pending').map((t) => [t.workId, t.kind]));
  const gateStatus: Partial<Record<HomeState['todos'][number]['kind'], WorkStatusCode>> = {
    waiting_input: 'waiting_input',
    needs_human: 'needs_human',
    spec_review: 'spec_review',
    acceptance: 'pending_acceptance',
    merge_approval: 'pending_merge',
    code_review: 'pending_review',
  };
  const recent = [...data.workList].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const works: HomeState['works'] = recent.map((work) => {
    const gate = gates.get(work.id);
    const status = work.status === 'waiting_human_gate' && gate ? gateStatus[gate] : undefined;
    return {
      id: work.id,
      key: work.workKey ?? '编号待同步',
      title: work.title,
      teamName: data.teams.find((team) => team.teamId === work.teamId)?.name ?? teamName,
      repository: work.repo ?? '',
      triggerMemberName: work.triggerMemberName ?? '—',
      status: status ?? statusOf(work.status),
      lastExecutionFailed:
        !isArchivedWork(work.status) && (work.latestRun?.status === 'failed' || work.status === 'failed'),
    };
  });
  const repos = data.repos.map((repo) => ({
    id: repo.id,
    name: repo.repo,
    integrationName: { github: 'GitHub', gitlab: 'GitLab', gitee: 'Gitee', custom: 'Git' }[
      data.providers[repo.repo] ?? 'github'
    ],
    healthStatus: data.connections.find((item) => item.id === data.bindings[repo.repo])?.healthStatus ?? 'unknown',
    activeWorksCount: works.filter(
      (w) => w.repository === repo.repo && w.status !== 'completed' && w.status !== 'cancelled',
    ).length,
  }));
  const nodes: HomeState['nodes'] = (data.nodes ?? [])
    .filter((n) => n.status !== 'revoked')
    .map((n) => ({
      id: n.nodeId,
      hostname: n.name,
      ownerName: data.member,
      version: n.version,
      status: n.status === 'online' || n.status === 'busy' ? n.status : 'offline',
    }));
  const state: HomeState = {
    orgId: session.orgId,
    orgName: session.orgName,
    teamName,
    works,
    repos,
    nodes,
    todos: data.todos,
    notifications,
  };
  const costs = data.costs?.map((row) => ({ repo: row.key, usd: row.teamApiCostUsd })) ?? null;
  const canAnswer = data.permissions.has('work.answer');
  return (
    <WorkbenchHomePage
      state={state}
      refreshedAt={refreshedAt}
      onQuickJump={onQuickJump}
      getRun={(workId) => {
        const run = runs.get(workId);
        if (!run) return undefined;
        const progress = data.workList.find((w) => w.id === workId)?.progress;
        return {
          id: run.id,
          durationMs: run.durationMs || (run.startedAt ? Math.max(0, Date.now() - Date.parse(run.startedAt)) : 0),
          progress: progress?.total ? progress.completed + '/' + progress.total : msg('执行中'),
          usage: '',
          open: () => openWork(workId),
        };
      }}
      busy={busy}
      memberId={session.user.memberId}
      memberName={data.member === '我' ? '' : data.member}
      onDirtyChange={onDirtyChange}
      onNavigate={navigate}
      canNavigate={(path) => livePaths.includes(path)}
      onOpenWork={openWork}
      cards={{
        costs,
        overview: overview ?? null,
        activity: data.activity?.items?.filter((i) => !session.teamId || i.teamId === session.teamId).slice(0, 4),
        online: data.summary && { online: data.summary.onlineNodes, total: data.summary.totalNodes },
        machinesUnavailable: !data.nodes,
        costsUnavailable: data.permissions.has('insight.usage_view') && !data.costs,
      }}
      actions={
        canAnswer
          ? {
              resolveTodo: ({ todoId, selectedOptionId, freeTextAnswer }) => {
                const item = data.todos.find((t) => t.id === todoId);
                if (item?.status !== 'pending') return;
                if (freeTextAnswer?.trim() && item.decisionCard.allowFreeTextAnswer) {
                  resolve(todoId, undefined, 'answer', freeTextAnswer.trim());
                  return;
                }
                const option = item?.decisionCard.options.find((o) => o.id === selectedOptionId);
                if (option) resolve(todoId, option.id, option.value);
              },
            }
          : {}
      }
    />
  );
}
