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
  const works: HomeState['works'] = data.workList.map((work) => ({
    id: work.id,
    key: work.externalUrl ? '#' + work.externalUrl.split('/').at(-1) : work.id,
    title: work.title,
    teamName: data.teams.find((team) => team.teamId === work.teamId)?.name ?? teamName,
    repository: work.repo ?? '',
    triggerMemberName: work.triggerMemberName ?? '—',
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
    notifications,
  };
  const costs = data.costs?.map((row) => ({ repo: row.key, usd: row.teamApiCostUsd })) ?? null;
  const canAnswer = data.permissions.has('work.answer');
  return (
    <WorkbenchHomePage
      state={state}
      busy={busy}
      memberId={session.user.memberId}
      memberName={data.member === '我' ? '' : data.member}
      onDirtyChange={onDirtyChange}
      onNavigate={navigate}
      canNavigate={(path) => livePaths.includes(path)}
      onOpenWork={openWork}
      cards={{
        costs,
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
