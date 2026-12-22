import { WorkbenchHomePage, type WorkbenchHomePageProps } from '@fasrun/plugin-entry-web';
import { WORK_STATUS_CODES, type WorkStatusCode } from '@fasrun/ui';
import type { PortalAuthSession } from '../auth.js';
import { livePaths, type TenantData } from './api/portal-api.js';

type HomeState = WorkbenchHomePageProps['state'];
function statusOf(status: string): WorkStatusCode {
  return (
    WORK_STATUS_CODES.find((code) => code === status) ??
    (status === 'waiting_human_gate' ? 'waiting_input' : status === 'failed' ? 'needs_human' : 'received')
  );
}

interface TenantHomeProps {
  session: PortalAuthSession;
  data: TenantData;
  navigate: (path: string) => void;
  openWork: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  refresh: () => void;
  resolve: (todoId: string, optionId: string, value: string) => void;
  busy: boolean;
}
export function TenantHome({
  session,
  data,
  navigate,
  openWork,
  onDirtyChange,
  refresh,
  resolve,
  busy,
}: TenantHomeProps) {
  const teamName = session.teamName ?? '全部团队';
  const works: HomeState['works'] = data.workList.map((work) => ({
    id: work.id,
    key: work.externalUrl ? '#' + work.externalUrl.split('/').at(-1) : work.id,
    title: work.title,
    teamName: data.teams.find((team) => team.teamId === work.teamId)?.name ?? teamName,
    repository: work.repo ?? '',
    triggerMemberName: work.triggerMemberId === session.user.memberId ? data.member : work.triggerMemberId,
    status: statusOf(work.status),
    lastExecutionFailed: work.status === 'failed',
  }));
  const repos = data.repos.map((repo) => ({
    id: repo.id,
    name: repo.repo,
    integrationName: 'GitHub',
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
    notifications: data.notifications,
  };
  const costs =
    data.costs
      ?.filter((row) => !session.teamId || repos.some((r) => r.name === row.key))
      .map((row) => ({ repo: row.key, usd: row.teamApiCostUsd })) ?? null;
  const canAnswer = data.permissions.has('work.answer') && !busy;
  const create = data.permissions.has('work.create');
  const firstAction = !repos.length
    ? { path: '/repos', label: '接入第一个开发仓库' }
    : !works.length && create
      ? { path: '/works/new', label: '发起第一项工作' }
      : undefined;
  return (
    <WorkbenchHomePage
      state={state}
      memberId={session.user.memberId}
      memberName={data.member}
      onDirtyChange={onDirtyChange}
      onNavigate={navigate}
      canNavigate={(path) => livePaths.includes(path)}
      onRefresh={refresh}
      onOpenWork={openWork}
      inboxEmptyAction={
        firstAction && (
          <button type="button" className="hb-end hb-primary" onClick={() => navigate(firstAction.path)}>
            {firstAction.label}
          </button>
        )
      }
      cards={{
        costs,
        machinesUnavailable: !data.nodes,
        costsUnavailable: data.permissions.has('insight.usage_view') && !data.costs,
      }}
      actions={
        canAnswer
          ? {
              resolveTodo: ({ todoId, selectedOptionId }) => {
                const item = data.todos.find((t) => t.id === todoId);
                const option = item?.decisionCard.options.find((o) => o.id === selectedOptionId);
                if (option) resolve(todoId, option.id, option.value);
              },
            }
          : {}
      }
    />
  );
}
